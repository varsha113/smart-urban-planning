const express = require('express');
const cors = require('cors');
const path = require('path');
const axios = require('axios');
require('dotenv').config();

// Initialize Express app
const app = express();
app.use(cors()); // Enable CORS for local testing
app.use(express.json()); // Parse JSON bodies

// API Configuration - Use environment variables with fallback to defaults
const WIKIPEDIA_URL = 'https://en.wikipedia.org/api/rest_v1/page/summary/';
const GITHUB_API_KEY = process.env.GITHUB_API_KEY;
const GITHUB_API_URL = 'https://api.github.com';
const GOOGLE_MAPS_API_KEY = process.env.GOOGLE_MAPS_API_KEY || 'AIzaSyCqDsJYJ7Y6evLGhrNgcNKMdNfrT3a1a10';
const GOOGLE_GEOCODING_URL = 'https://maps.googleapis.com/maps/api/geocode/json';
const OPEN_METEO_URL = 'https://api.open-meteo.com/v1/forecast';
const GOOGLE_SEARCH_API_KEY = process.env.GOOGLE_SEARCH_API_KEY || GOOGLE_MAPS_API_KEY;
const GOOGLE_SEARCH_ENGINE_ID = process.env.GOOGLE_SEARCH_ENGINE_ID || '';
const GOOGLE_SEARCH_URL = 'https://www.googleapis.com/customsearch/v1';

// Wikipedia requires a User-Agent header to prevent 403 errors
const WIKIPEDIA_HEADERS = {
    'User-Agent': 'MidtownChatbot/1.0 (https://localhost:5000; contact@example.com)'
};

// Get the directory where this script is located
const BASE_DIR = __dirname;

// Chat route for chatbot logic - MUST be before catch-all route
app.post('/chat', async (req, res) => {
    const data = req.body;
    const userMessage = (data.message || '').trim().toLowerCase();
    const mode = (data.mode || 'pedia').trim().toLowerCase();

    let botResponse = { response: "Sorry, I couldn't process your request.", image: null };

    try {
        if (mode === "pedia") {
            if (userMessage.includes('weather')) {
                const city = extractCity(userMessage);
                if (city) {
                    botResponse = { response: await getWeather(city), image: null };
                } else {
                    botResponse = { response: "Please specify a city for the weather.", image: null };
                }
            } else if (userMessage.includes('code') || userMessage.includes('github')) {
                const query = userMessage.replace('code', '').replace('github', '').trim();
                if (query) {
                    botResponse = { response: await searchGithubCode(query), image: null };
                } else {
                    botResponse = { response: "Please specify a query for the code search.", image: null };
                }
            } else if (userMessage.includes('hospital') || userMessage.includes('pincode')) {
                botResponse = {
                    response: "This functionality is not available in Midtown Pedia mode. Please switch to Midtown Tracker mode for this request.",
                    image: null
                };
            } else {
                const fetchImage = userMessage.includes('image');
                const userMessageOriginal = userMessage.replace("image", "").trim();
                
                // Check if it's a conversational query first
                const convResponse = getConversationalResponse(userMessageOriginal);
                if (convResponse) {
                    botResponse = { response: convResponse, image: null };
                } else {
                    // Try Wikipedia first
                    const wikiData = await getWikipediaSummaryAndImage(userMessageOriginal, fetchImage);
                    const wikiSummary = wikiData.summary || "";
                    
                    // Check if Wikipedia failed or returned disambiguation
                    if (wikiSummary.startsWith("Sorry, I couldn't find") || 
                        wikiSummary.startsWith("I found multiple results") ||
                        wikiSummary.startsWith("Sorry, I encountered") ||
                        wikiSummary.length < 50) {
                        // Wikipedia failed or disambiguation, use Google Search API
                        console.log(`Wikipedia failed for '${userMessageOriginal}', trying Google Search...`);
                        const googleResult = await getGoogleSearchInfo(userMessageOriginal);
                        if (googleResult) {
                            botResponse = { response: googleResult, image: wikiData.image };
                        } else {
                            // Even Google failed, provide helpful response
                            botResponse = { response: getIntelligentResponse(userMessageOriginal), image: null };
                        }
                    } else {
                        botResponse = { response: wikiSummary, image: wikiData.image };
                    }
                }
            }
        } else if (mode === "tracker") {
            if (userMessage.includes('hospital') || userMessage.includes('pincode')) {
                const pincode = extractPincode(userMessage);
                if (pincode) {
                    botResponse = { response: await getNearestHospitals(pincode), image: null };
                } else {
                    botResponse = { response: "Please provide a valid pincode to find hospitals.", image: null };
                }
            } else {
                botResponse = {
                    response: "This functionality is not available in Midtown Tracker mode. Please switch to Midtown Pedia mode for this request.",
                    image: null
                };
            }
        } else {
            botResponse = { response: "Invalid mode selected.", image: null };
        }
    } catch (error) {
        console.error(`Error processing chat request: ${error}`);
        botResponse = { response: "An error occurred while processing your request.", image: null };
    }

    res.json(botResponse);
});

// Serve static files (CSS, images, etc.)
app.use(express.static(BASE_DIR, {
    dotfiles: 'ignore',
    index: false
}));

// Home route - serve the chatbot HTML
app.get('/', (req, res) => {
    res.sendFile(path.join(BASE_DIR, 'Chatbot.html'));
});

// Function to extract the city from user message
function extractCity(userMessage) {
    const commonWords = ['weather', 'what\'s', 'the', 'is', 'it', 'in', 'for'];
    const words = userMessage.split(' ');
    const city = words.filter(word => !commonWords.includes(word.toLowerCase())).join(' ');
    console.log(`Extracted city: ${city}`);
    return city.trim() || null;
}

// Function to extract the pincode from user message
function extractPincode(userMessage) {
    const words = userMessage.split(' ');
    for (const word of words) {
        if (/^\d{6}$/.test(word)) {
            return word;
        }
    }
    return null;
}

// Function to fetch weather data using Google Geocoding API + Open-Meteo
async function getWeather(city) {
    try {
        console.log(`Fetching weather for city: ${city}`);
        
        const geocodeParams = {
            address: city,
            key: GOOGLE_MAPS_API_KEY
        };
        const geocodeResponse = await axios.get(GOOGLE_GEOCODING_URL, { params: geocodeParams, timeout: 10000 });
        const geocodeData = geocodeResponse.data;
        
        if (geocodeData.status !== 'OK' || !geocodeData.results || geocodeData.results.length === 0) {
            if (geocodeData.status === 'REQUEST_DENIED') {
                return "Sorry, there's an issue with the Google Maps API key. Please check your API key configuration.";
            }
            return `Sorry, I couldn't find the location '${city}'. Please check the city name and try again.`;
        }
        
        const location = geocodeData.results[0].geometry.location;
        const lat = location.lat;
        const lon = location.lng;
        const cityName = geocodeData.results[0].formatted_address || city;
        
        console.log(`Found coordinates for ${city}: lat=${lat}, lon=${lon}`);
        
        const weatherParams = {
            latitude: lat,
            longitude: lon,
            current: 'temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m',
            timezone: 'auto'
        };
        const weatherResponse = await axios.get(OPEN_METEO_URL, { params: weatherParams, timeout: 10000 });
        const weatherData = weatherResponse.data;
        
        if (!weatherData.current) {
            return `Sorry, I couldn't fetch weather data for ${cityName}. Please try again.`;
        }
        
        const current = weatherData.current;
        const temperature = current.temperature_2m || 'N/A';
        const humidity = current.relative_humidity_2m || 'N/A';
        const windSpeed = current.wind_speed_10m || 'N/A';
        const weatherCode = current.weather_code || null;
        
        const weatherDescriptions = {
            0: 'clear sky', 1: 'mainly clear', 2: 'partly cloudy', 3: 'overcast',
            45: 'foggy', 48: 'depositing rime fog',
            51: 'light drizzle', 53: 'moderate drizzle', 55: 'dense drizzle',
            56: 'light freezing drizzle', 57: 'dense freezing drizzle',
            61: 'slight rain', 63: 'moderate rain', 65: 'heavy rain',
            66: 'light freezing rain', 67: 'heavy freezing rain',
            71: 'slight snow fall', 73: 'moderate snow fall', 75: 'heavy snow fall',
            77: 'snow grains', 80: 'slight rain showers', 81: 'moderate rain showers',
            82: 'violent rain showers', 85: 'slight snow showers', 86: 'heavy snow showers',
            95: 'thunderstorm', 96: 'thunderstorm with slight hail', 99: 'thunderstorm with heavy hail'
        };
        const weatherDescription = weatherDescriptions[weatherCode] || 'unknown conditions';
        
        const unitTemp = (weatherData.current_units && weatherData.current_units.temperature_2m) || '°C';
        const unitWind = (weatherData.current_units && weatherData.current_units.wind_speed_10m) || 'km/h';
        
        return `The weather in ${cityName} is ${weatherDescription} with a temperature of ${temperature}${unitTemp}. Humidity: ${humidity}%, Wind Speed: ${windSpeed} ${unitWind}.`;
        
    } catch (error) {
        if (error.code === 'ECONNABORTED') {
            return `Request timed out while fetching weather for ${city}. Please try again.`;
        }
        if (error.response) {
            console.error(`Error fetching weather: ${error}`);
            return "Sorry, I encountered a connection error while fetching weather. Please check your internet connection and try again.";
        }
        console.error(`Error fetching weather: ${error}`);
        return `Sorry, an error occurred while fetching weather for ${city}. Please try again.`;
    }
}

// Function to fetch coordinates from Google Maps Geocoding API
async function getCoordinatesFromPincode(pincode) {
    try {
        console.log(`Fetching coordinates for pincode: ${pincode}`);
        const params = {
            address: pincode,
            key: GOOGLE_MAPS_API_KEY
        };
        const response = await axios.get(GOOGLE_GEOCODING_URL, { params, timeout: 10000 });
        const data = response.data;

        const status = data.status || 'UNKNOWN';
        
        if (status === 'OK' && data.results && data.results.length > 0) {
            const location = data.results[0].geometry.location;
            return [location.lat, location.lng];
        } else if (status === 'REQUEST_DENIED') {
            const errorMessage = data.error_message || 'API key is invalid or restricted';
            console.error(`Google Maps API error: REQUEST_DENIED - ${errorMessage}`);
            return [null, null];
        } else if (status === 'ZERO_RESULTS') {
            console.error(`Google Maps API: No results found for pincode ${pincode}`);
            return [null, null];
        } else {
            const errorMessage = data.error_message || 'Unknown error';
            console.error(`Google Maps API error: ${status} - ${errorMessage}`);
            return [null, null];
        }
    } catch (error) {
        if (error.code === 'ECONNABORTED') {
            console.error(`Timeout while fetching coordinates for pincode ${pincode}`);
            return [null, null];
        }
        console.error(`Error fetching coordinates: ${error}`);
        return [null, null];
    }
}

// Function to fetch and format nearest hospitals
async function getNearestHospitals(pincode) {
    try {
        const [lat, lon] = await getCoordinatesFromPincode(pincode);
        if (!lat || !lon) {
            return `Sorry, I couldn't find the location for pincode ${pincode}. Please check if the pincode is correct, or ensure your Google Maps API key is valid and has Geocoding API enabled.`;
        }

        console.log(`Coordinates for pincode ${pincode}: lat=${lat}, lon=${lon}`);

        const overpassUrl = "https://overpass-api.de/api/interpreter";
        
        const overpassQuery = `
        [out:json];
        node["amenity"="hospital"](around:3000,${lat},${lon});
        out body;
        `;
        
        const response = await axios.post(overpassUrl, overpassQuery.trim());
        const data = response.data;

        const hospitals = [];
        if (data.elements && data.elements.length > 0) {
            data.elements.slice(0, 20).forEach((hospital, index) => {
                const name = (hospital.tags && hospital.tags.name) || 'Unknown Hospital';
                const phone = (hospital.tags && hospital.tags.phone) || 'Phone not available';
                hospitals.push(`${index + 1}. ${name} (Phone: ${phone})`);
            });
        } else {
            hospitals.push("No hospitals found.");
        }

        const result = `Nearest Hospitals near pincode ${pincode}:\n${hospitals.join('\n')}`;
        return result;
    } catch (error) {
        console.error(`Error fetching hospitals: ${error}`);
        return "Error fetching nearest hospitals.";
    }
}

// Function to fetch summary and image from Wikipedia API
async function getWikipediaSummaryAndImage(topic, fetchImage = false) {
    try {
        console.log(`Fetching Wikipedia summary and image for topic: ${topic}`);
        const topicClean = topic.replace(/ /g, '_');
        let summaryResponse;
        try {
            summaryResponse = await axios.get(
                `${WIKIPEDIA_URL}${topicClean}`,
                { headers: WIKIPEDIA_HEADERS, timeout: 10000 }
            );
        } catch (error) {
            if (error.response && error.response.status === 404) {
                // Wikipedia not found, try Google Search
                console.log(`Wikipedia returned 404 for '${topic}', trying Google Search...`);
                const googleResult = await getGoogleSearchInfo(topic);
                if (googleResult) {
                    return { summary: googleResult, image: null };
                }
                return { summary: getIntelligentResponse(topic), image: null };
            } else if (error.response && error.response.status === 403) {
                summaryResponse = await axios.get(
                    `${WIKIPEDIA_URL}${topic}`,
                    { headers: WIKIPEDIA_HEADERS, timeout: 10000 }
                );
                if (summaryResponse.status !== 200) {
                    return { summary: `Sorry, I encountered an error while searching for '${topic}'. Please try again.`, image: null };
                }
            } else {
                console.error(`Wikipedia API returned status ${error.response ? error.response.status : 'unknown'}`);
                return { summary: `Sorry, I encountered an error while searching for '${topic}'. Please try again.`, image: null };
            }
        }
        
        const summaryData = summaryResponse.data;
        
        // Check for disambiguation - automatically get most relevant result
        const extractText = (summaryData.extract || '').toLowerCase();
        const title = (summaryData.title || '').toLowerCase();
        const isDisambiguation = (
            (summaryData.type && summaryData.type === 'disambiguation') ||
            extractText.includes('may refer to') ||
            extractText.includes('may refer to:') ||
            extractText.includes('or variants may refer to') ||
            extractText.includes('or variants may refer') ||
            title.includes('(disambiguation)') ||
            (extractText.length > 0 && extractText.length < 500 && extractText.includes('may refer'))
        );
        
        if (isDisambiguation) {
            console.log(`Disambiguation detected for '${topic}', finding most relevant result...`);
            // Use Wikipedia search to find most relevant page
            const searchUrl = "https://en.wikipedia.org/w/api.php";
            const searchParams = {
                action: "query",
                list: "search",
                srsearch: topic,
                srlimit: 1,
                format: "json"
            };
            try {
                const searchResponse = await axios.get(searchUrl, { params: searchParams, headers: WIKIPEDIA_HEADERS, timeout: 10000 });
                
                if (searchResponse.status === 200) {
                    const searchData = searchResponse.data;
                    const searchResults = (searchData.query && searchData.query.search) || [];
                    
                    if (searchResults.length > 0) {
                        const mostRelevantTitle = searchResults[0].title || topic;
                        const mostRelevantClean = mostRelevantTitle.replace(/ /g, '_');
                        
                        // Fetch the actual page
                        const relevantResponse = await axios.get(
                            `${WIKIPEDIA_URL}${mostRelevantClean}`,
                            { headers: WIKIPEDIA_HEADERS, timeout: 10000 }
                        );
                        
                        if (relevantResponse.status === 200) {
                            const relevantData = relevantResponse.data;
                            let summary = relevantData.extract || '';
                            
                            // Check if result is also disambiguation
                            const summaryCheck = summary.toLowerCase();
                            if (summaryCheck.includes('may refer to') || 
                                summaryCheck.includes('or variants may refer to') ||
                                (summary.length < 300 && summaryCheck.includes('may refer'))) {
                                // Still disambiguation, use Google Search
                                console.log(`Even most relevant result is disambiguation, using Google Search...`);
                                const googleResult = await getGoogleSearchInfo(topic);
                                if (googleResult) {
                                    return { summary: googleResult, image: null };
                                }
                                return { summary: getIntelligentResponse(topic), image: null };
                            }
                            
                            if (summary.length > 50) {
                                const imageUrl = (relevantData.thumbnail && relevantData.thumbnail.source) || null;
                                if (mostRelevantTitle.toLowerCase() !== topic.toLowerCase()) {
                                    summary = `Information about '${mostRelevantTitle}' (most relevant result for '${topic}'):\n\n${summary}`;
                                }
                                return { summary: summary, image: imageUrl || null };
                            }
                        }
                    }
                }
            } catch (error) {
                console.log(`Wikipedia search failed for disambiguation, trying Google Search...`);
            }
            
            // If Wikipedia search fails, use Google Search
            const googleResult = await getGoogleSearchInfo(topic);
            if (googleResult) {
                return { summary: googleResult, image: null };
            }
            
            // Final fallback
            return { summary: getIntelligentResponse(topic), image: null };
        }
        
        let summary = summaryData.extract || `No summary found for ${topic}.`;
        
        // Check if summary contains disambiguation pattern
        const summaryLower = summary.toLowerCase();
        if (summaryLower.includes('may refer to') || 
            summaryLower.includes('or variants may refer to') ||
            (summary.length < 300 && summaryLower.includes('may refer'))) {
            // This is disambiguation text, use Google Search instead
            console.log(`Summary contains disambiguation text, using Google Search...`);
            const googleResult = await getGoogleSearchInfo(topic);
            if (googleResult) {
                return { summary: googleResult, image: null };
            }
            return { summary: getIntelligentResponse(topic), image: null };
        }
        
        if (!summary || summary.includes('No summary found') || summary.trim().length < 10) {
            // Try Google Search as fallback
            const googleResult = await getGoogleSearchInfo(topic);
            if (googleResult) {
                return { summary: googleResult, image: null };
            }
            return { summary: getIntelligentResponse(topic), image: null };
        }
        
        let imageUrl = (summaryData.thumbnail && summaryData.thumbnail.source) || null;
        if (fetchImage && !imageUrl) {
            try {
                const imageResponse = await axios.get(
                    "https://en.wikipedia.org/w/api.php",
                    {
                        params: {
                            action: "query",
                            titles: topicClean,
                            prop: "pageimages",
                            format: "json",
                            pithumbsize: 500
                        },
                        headers: WIKIPEDIA_HEADERS,
                        timeout: 10000
                    }
                );
                const imageData = imageResponse.data;
                const pages = (imageData.query && imageData.query.pages) || {};
                for (const pageId in pages) {
                    const page = pages[pageId];
                    if (page.thumbnail && page.thumbnail.source) {
                        imageUrl = page.thumbnail.source;
                        break;
                    }
                }
            } catch (error) {
                console.error(`Error fetching Wikipedia image: ${error}`);
            }
        }
        return { summary: summary, image: imageUrl || null };
    } catch (error) {
        if (error.code === 'ECONNABORTED') {
            return { summary: `Request timed out while searching for '${topic}'. Please try again.`, image: null };
        }
        if (error.response) {
            console.error(`Error fetching Wikipedia data: ${error}`);
            return { summary: "Sorry, I encountered a connection error. Please check your internet connection and try again.", image: null };
        }
        console.error(`Error fetching Wikipedia data: ${error}`);
        return { summary: `Sorry, I couldn't fetch information about '${topic}'. Please try again with a different query.`, image: null };
    }
}

// Function to search GitHub for code
async function searchGithubCode(query) {
    try {
        console.log(`Searching GitHub for: ${query}`);
        const headers = {
            'Authorization': `token ${GITHUB_API_KEY}`,
            'Accept': 'application/vnd.github.v3+json'
        };
        const params = { q: query, sort: 'best-match', order: 'desc' };
        const response = await axios.get(`${GITHUB_API_URL}/search/code`, { headers, params });
        const data = response.data;
        if (response.status === 200 && data.items && data.items.length > 0) {
            const item = data.items[0];
            const fileName = item.name || 'Unknown file';
            const repoName = (item.repository && item.repository.full_name) || 'Unknown repository';
            const fileUrl = item.html_url || 'Unknown URL';
            return `Found: ${fileName} in ${repoName}. URL: ${fileUrl}`;
        }
        return "No code matches found for your query.";
    } catch (error) {
        console.error(`Error searching GitHub: ${error}`);
        return `Error searching GitHub: ${error.message}`;
    }
}

// Function to get information from Google Custom Search API
async function getGoogleSearchInfo(query) {
    try {
        console.log(`Searching Google for: ${query}`);
        
        // If no Custom Search Engine ID, use DuckDuckGo as free alternative
        if (!GOOGLE_SEARCH_ENGINE_ID) {
            return await getDuckDuckGoInfo(query);
        }
        
        const params = {
            key: GOOGLE_SEARCH_API_KEY,
            cx: GOOGLE_SEARCH_ENGINE_ID,
            q: query,
            num: 3
        };
        const response = await axios.get(GOOGLE_SEARCH_URL, { params, timeout: 10000 });
        
        if (response.status === 200) {
            const data = response.data;
            const items = data.items || [];
            
            if (items.length > 0) {
                // Get the best result
                const firstResult = items[0];
                const title = firstResult.title || '';
                const snippet = firstResult.snippet || '';
                const link = firstResult.link || '';
                
                // Format the response
                let result = `${title}\n\n${snippet}`;
                if (link) {
                    result += `\n\nSource: ${link}`;
                }
                return result;
            }
        }
        
        // If Google fails, try DuckDuckGo
        return await getDuckDuckGoInfo(query);
    } catch (error) {
        console.error(`Error searching Google: ${error}`);
        // Fallback to DuckDuckGo
        return await getDuckDuckGoInfo(query);
    }
}

// Function to get information from DuckDuckGo (Free, no API key needed)
async function getDuckDuckGoInfo(query) {
    try {
        console.log(`Searching DuckDuckGo for: ${query}`);
        const url = "https://api.duckduckgo.com/";
        const params = {
            q: query,
            format: 'json',
            no_html: '1',
            skip_disambig: '1'
        };
        const response = await axios.get(url, { params, timeout: 10000 });
        
        if (response.status === 200) {
            const data = response.data;
            
            // Check for Abstract (direct answer)
            const abstractText = data.AbstractText || '';
            const abstractUrl = data.AbstractURL || '';
            
            if (abstractText) {
                let result = abstractText;
                if (abstractUrl) {
                    result += `\n\nSource: ${abstractUrl}`;
                }
                return result;
            }
            
            // Check for Answer (one-liner answers)
            const answer = data.Answer || '';
            if (answer) {
                return answer;
            }
            
            // Check for Definition
            const definition = data.Definition || '';
            const definitionUrl = data.DefinitionURL || '';
            if (definition) {
                let result = definition;
                if (definitionUrl) {
                    result += `\n\nSource: ${definitionUrl}`;
                }
                return result;
            }
            
            // Check for RelatedTopics
            const related = data.RelatedTopics || [];
            if (related && related.length > 0) {
                const firstTopic = related[0];
                if (typeof firstTopic === 'object' && firstTopic.Text) {
                    const text = firstTopic.Text || '';
                    if (text) {
                        return text.substring(0, 500) + "...";
                    }
                }
            }
        }
        
        return null;
    } catch (error) {
        console.error(`Error searching DuckDuckGo: ${error}`);
        return null;
    }
}

// Function to handle conversational queries
function getConversationalResponse(query) {
    /**Handle conversational queries like 'how are you', greetings, etc.*/
    const queryLower = query.toLowerCase().trim();
    
    // Greetings
    const greetings = ['hi', 'hello', 'hey', 'good morning', 'good afternoon', 'good evening'];
    if (greetings.some(g => queryLower.startsWith(g))) {
        return "Hello! I'm Midtown Chatbot. I can help you with:\n- Wikipedia searches\n- Weather information\n- Hospital locations\n- GitHub code searches\n- General knowledge questions\n\nWhat would you like to know?";
    }
    
    // How are you
    if (['how are you', 'how are u', 'how r u', 'how are you doing', 'what\'s up', 'whats up', 'wassup', 'sup'].includes(queryLower)) {
        return "I'm doing great! I'm here and ready to help you with any questions or information you need. What can I help you with today?";
    }
    
    // What can you do
    if (['what can you do', 'what do you do', 'help', 'what are you'].some(phrase => queryLower.includes(phrase))) {
        return "I'm Midtown Chatbot, your intelligent assistant! I can:\n\n• Search Wikipedia for information on any topic\n• Get weather updates for any city\n• Find hospitals near a pincode (M-Tracker mode)\n• Search GitHub for code examples\n• Answer general knowledge questions using Google Search\n• Have friendly conversations\n\nJust ask me anything!";
    }
    
    // Thank you
    if (['thank you', 'thanks', 'thank you very much', 'ty'].includes(queryLower)) {
        return "You're welcome! Feel free to ask me anything else. I'm here to help!";
    }
    
    // Bye
    if (['bye', 'goodbye', 'see you', 'see ya', 'bye bye'].includes(queryLower)) {
        return "Goodbye! Have a great day! Feel free to come back anytime if you have more questions.";
    }
    
    return null;
}

// Function to provide intelligent responses when all else fails
function getIntelligentResponse(query) {
    /**Provide intelligent, helpful responses for any query*/
    const queryLower = query.toLowerCase().trim();
    const words = query.split(' ');
    
    // For single words or short queries
    if (words.length <= 2) {
        return `'${query}' could refer to different things. Here's what I know:\n\n• '${query.charAt(0).toUpperCase() + query.slice(1)}' might be:\n  - A name (person)\n  - A place or location\n  - A concept or term\n  - A cultural reference\n\nTo get specific information, try:\n- 'Who is ${query}?' (for people)\n- 'What is ${query}?' (for concepts)\n- 'Where is ${query}?' (for places)\n- Or provide more context about what you'd like to know!`;
    }
    
    // For questions
    if (query.includes('?') || ['what', 'who', 'where', 'when', 'why', 'how'].some(word => queryLower.includes(word))) {
        return `Regarding: '${query}'\n\nI couldn't find specific information in my sources. Here are some suggestions:\n\n• Try rephrasing with more specific keywords\n• Ask about well-known topics (e.g., 'What is Python?')\n• Provide more context about what you're looking for\n\nFor example:\n- Instead of '${query}'\n- Try: 'What is [specific topic]?' or 'Tell me about [subject]'`;
    }
    
    // Default helpful response
    return `I understand you're asking about '${query}'. While I couldn't find specific information on that topic, here are some suggestions:\n\n• Try asking more specifically (e.g., 'What is [topic]?', 'Who is [person]?')\n• Ask about weather: 'weather in [city]'\n• Find hospitals: 'hospital pincode [pincode]'\n• Or say 'hi' to chat!\n\nWhat would you like to know?`;
}

// Run the Express app
const PORT = process.env.PORT || 5000;
app.listen(PORT, '127.0.0.1', () => {
    console.log("\n" + "=".repeat(50));
    console.log("Midtown Chatbot Server Starting...");
    console.log("=".repeat(50));
    console.log(`Server running on: http://127.0.0.1:${PORT}`);
    console.log(`Open your browser and navigate to: http://localhost:${PORT}`);
    console.log("=".repeat(50) + "\n");
});

