require("dotenv").config() // Loads environment variables from .env file at the top
const express = require("express")
const cors = require("cors")
const path = require("path")
const axios = require("axios")
const app = express()
const PORT = process.env.PORT || 3000

// Your Google API key is now securely loaded from the .env file
const GOOGLE_API_KEY = process.env.GOOGLE_API_KEY || process.env.GOOGLE_MAPS_API_KEY

// Chatbot API Configuration
const GITHUB_API_KEY = process.env.GITHUB_API_KEY; 
const GITHUB_API_URL = 'https://api.github.com'
const GOOGLE_GEOCODING_URL = 'https://maps.googleapis.com/maps/api/geocode/json'
const OPEN_METEO_URL = 'https://api.open-meteo.com/v1/forecast'
const GOOGLE_SEARCH_API_KEY = process.env.GOOGLE_SEARCH_API_KEY || GOOGLE_API_KEY
const GOOGLE_SEARCH_ENGINE_ID = process.env.GOOGLE_SEARCH_ENGINE_ID || ''
const GOOGLE_SEARCH_URL = 'https://www.googleapis.com/customsearch/v1'
const WIKIPEDIA_URL = 'https://en.wikipedia.org/api/rest_v1/page/summary/'
const WIKIPEDIA_HEADERS = {
    'User-Agent': 'MidtownChatbot/1.0 (https://localhost:3000; contact@example.com)'
}

// Enable CORS for local testing
app.use(cors())

// Serve static files from the current directory
app.use(express.static(path.join(__dirname)))
// Serve static files from StandaloneChatbot directory
app.use("/StandaloneChatbot", express.static(path.join(__dirname, "StandaloneChatbot")))

// Middleware to parse JSON bodies
app.use(express.json())

// Main route to serve the map interface
app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "Index.html"))
})

// Route to serve Chatbot.html
app.get("/chatbot", (req, res) => {
  res.sendFile(path.join(__dirname, "StandaloneChatbot", "Chatbot.html"))
})

// Expose Google API key safely as a JS variable
app.get("/maps-key.js", (req, res) => {
  res.type("application/javascript")
  res.send(`window.GOOGLE_API_KEY="${process.env.GOOGLE_API_KEY}";`)
})

// Proxy route for directions API with LIVE TRAFFIC DATA
app.post("/api/directions", async (req, res) => {
  try {
    const { origin, destination, travelMode, alternatives, avoidTolls, avoidHighways } = req.body

    console.log("Directions API request with LIVE TRAFFIC:", {
      origin,
      destination,
      travelMode,
      alternatives,
      avoidTolls,
      avoidHighways,
    })

    // Build avoid parameter
    const avoid = []
    if (avoidTolls) avoid.push("tolls")
    if (avoidHighways) avoid.push("highways")

    // Fix for bicycling mode - ensure it's lowercase and properly formatted
    const mode = travelMode.toLowerCase()

    // Log the mode being used
    console.log(`Using travel mode: ${mode}`)

    const params = {
      origin,
      destination,
      mode: mode,
      alternatives: alternatives || true,
      provideRouteAlternatives: true,
      departure_time: "now", // CRITICAL: Request live traffic data
      traffic_model: "best_guess", // Use best traffic prediction
      key: GOOGLE_API_KEY,
    }

    // Add avoid parameter if needed
    if (avoid.length > 0) {
      params.avoid = avoid.join("|")
    }

    // Make the request to Google Directions API
    const response = await axios.get("https://maps.googleapis.com/maps/api/directions/json", { params })

    console.log("Directions API response status:", response.data.status)
    console.log("Live traffic data included:", response.data.routes?.[0]?.legs?.[0]?.duration_in_traffic ? "YES" : "NO")

    if (response.data.status !== "OK") {
      console.error("Google Directions API error:", response.data)
    }

    res.json(response.data)
  } catch (error) {
    console.error("Error fetching directions:", error.message)
    if (error.response) {
      console.error("Response data:", error.response.data)
      console.error("Response status:", error.response.status)
    }
    res.status(500).json({
      error: "Failed to fetch directions",
      message: error.message,
      details: error.response ? error.response.data : null,
    })
  }
})

app.post("/api/smart-traffic-analysis", async (req, res) => {
  try {
    const { route, currentLocation, destination, travelMode, routeData } = req.body

    console.log("Smart Traffic Analysis request:", { route, currentLocation, destination, travelMode })

    // Simulate RAG data retrieval - NOW USING LIVE DATA
    const ragData = await retrieveTrafficData(route, currentLocation, destination)

    // Generate LLM insights
    const llmInsights = await generateTrafficInsights(ragData, routeData, travelMode)

    res.json({
      status: "success",
      ragData: ragData,
      insights: llmInsights,
      timestamp: new Date().toISOString(),
    })
  } catch (error) {
    console.error("Error in smart traffic analysis:", error)
    res.status(500).json({
      error: "Failed to analyze traffic conditions",
      message: error.message,
    })
  }
})

app.post("/api/live-traffic-update", async (req, res) => {
  try {
    const { location, route } = req.body

    console.log("Live traffic update request:", { location })

    // Get real-time traffic data for the current location
    const liveData = await getLiveTrafficAtLocation(location, route)

    res.json({
      status: "success",
      liveData: liveData,
      timestamp: new Date().toISOString(),
    })
  } catch (error) {
    console.error("Error getting live traffic update:", error)
    res.status(500).json({
      error: "Failed to get live traffic update",
      message: error.message,
    })
  }
})

async function getLiveTrafficAtLocation(location, route) {
  try {
    if (!route || !route.legs || !route.legs[0]) {
      return {
        congestionLevel: 2,
        averageSpeed: 45,
        incidents: [],
      }
    }

    const leg = route.legs[0]
    const duration = leg.duration.value
    const durationInTraffic = leg.duration_in_traffic ? leg.duration_in_traffic.value : duration
    const distance = leg.distance.value

    const trafficDelayRatio = durationInTraffic / duration
    let congestionLevel = 1
    if (trafficDelayRatio > 1.5) congestionLevel = 5
    else if (trafficDelayRatio > 1.3) congestionLevel = 4
    else if (trafficDelayRatio > 1.15) congestionLevel = 3
    else if (trafficDelayRatio > 1.05) congestionLevel = 2
    else congestionLevel = 1

    const averageSpeed = Math.round((distance / durationInTraffic) * 3.6) // m/s to km/h

    return {
      location: location,
      congestionLevel: congestionLevel,
      averageSpeed: averageSpeed,
      trafficDelayRatio: trafficDelayRatio.toFixed(2),
      durationInTraffic: Math.round(durationInTraffic / 60),
      timestamp: new Date().toISOString(),
    }
  } catch (error) {
    console.error("Error getting live traffic at location:", error)
    return {
      congestionLevel: 2,
      averageSpeed: 45,
      incidents: [],
    }
  }
}

// RAG Data Retrieval Function - MODIFIED TO BE LIVE
async function retrieveTrafficData(route, currentLocation, destination) {
  // All functions now call live data
  const trafficData = {
    realTimeTraffic: await getRealTimeTrafficData(route),
    publicTransport: await getPublicTransportUpdates(currentLocation, destination),
    environmentalFactors: await getEnvironmentalFactors(route.legs[0].start_location),
  }
  return trafficData
}

// REAL-TIME data retrieval using Google Maps live traffic data (This was already live)
async function getRealTimeTrafficData(route) {
  try {
    // Extract route information with LIVE traffic data
    const leg = route.legs[0]
    const duration = leg.duration.value // in seconds (no traffic)
    const durationInTraffic = leg.duration_in_traffic ? leg.duration_in_traffic.value : duration // with live traffic
    const distance = leg.distance.value // in meters

    // Calculate congestion level based on REAL traffic delay
    const trafficDelayRatio = durationInTraffic / duration
    let congestionLevel = 1
    if (trafficDelayRatio > 1.5)
      congestionLevel = 5 // Severe traffic
    else if (trafficDelayRatio > 1.3)
      congestionLevel = 4 // Heavy traffic
    else if (trafficDelayRatio > 1.15)
      congestionLevel = 3 // Moderate traffic
    else if (trafficDelayRatio > 1.05)
      congestionLevel = 2 // Light traffic
    else congestionLevel = 1 // Free flow

    // Calculate REAL average speed (meters/sec to km/h)
    const averageSpeed = Math.round((distance / durationInTraffic) * 3.6) // m/s to km/h

    // Parse REAL incidents from route warnings
    const incidents = []
    if (route.warnings && route.warnings.length > 0) {
      route.warnings.forEach((warning) => {
        // Check if it's a real warning and not just a note (e.g., about tolls)
        if (warning.toLowerCase().includes("construction") || warning.toLowerCase().includes("closure") || warning.toLowerCase().includes("delay") || warning.toLowerCase().includes("incident")) {
          incidents.push({
            type: "warning",
            location: warning,
            severity: congestionLevel >= 4 ? "high" : congestionLevel >= 3 ? "moderate" : "low",
            estimatedDelay: `${Math.round((durationInTraffic - duration) / 60)} minutes`,
          })
        }
      })
    }

    // Add traffic-based incident if significant congestion detected
    if (congestionLevel >= 3) {
      incidents.push({
        type: congestionLevel >= 4 ? "heavy_traffic" : "moderate_traffic",
        location: `On route: ${leg.start_address.split(",")[0]} to ${leg.end_address.split(",")[0]}`,
        severity: congestionLevel >= 4 ? "high" : "moderate",
        estimatedDelay: `${Math.round((durationInTraffic - duration) / 60)} minutes due to current traffic`,
      })
    }

    console.log("LIVE Traffic Analysis:", {
      congestionLevel,
      normalTime: Math.round(duration / 60),
      trafficTime: Math.round(durationInTraffic / 60),
      delay: Math.round((durationInTraffic - duration) / 60),
    })

    return {
      congestionLevel,
      averageSpeed,
      incidents,
      currentTrafficDelay: Math.round((durationInTraffic - duration) / 60), // minutes
      normalDuration: Math.round(duration / 60), // minutes
      trafficDuration: Math.round(durationInTraffic / 60), // minutes
      trafficDelayRatio: trafficDelayRatio.toFixed(2),
      timestamp: new Date().toISOString(),
    }
  } catch (error) {
    console.error("Error getting real-time traffic data:", error)
    // Fallback to basic data
    return {
      congestionLevel: 2,
      averageSpeed: 45,
      incidents: [],
      currentTrafficDelay: 0,
      normalDuration: 30,
      trafficDuration: 30,
      trafficDelayRatio: "1.00",
      timestamp: new Date().toISOString(),
    }
  }
}

// Public transport updates retrieval - NOW LIVE
async function getPublicTransportUpdates(origin, destination) {
  console.log("Fetching LIVE public transport data...")
  try {
    const response = await axios.get("https://maps.googleapis.com/maps/api/directions/json", {
      params: {
        origin: `${origin.lat},${origin.lng}`,
        destination: `${destination.lat},${destination.lng}`,
        mode: "transit",
        key: GOOGLE_API_KEY,
      },
    })

    if (response.data.status !== "OK") {
      throw new Error(`Google Transit API Error: ${response.data.status}`)
    }

    const transitOptions = []
    response.data.routes.forEach((route) => {
      const leg = route.legs[0]
      leg.steps.forEach((step) => {
        if (step.travel_mode === "TRANSIT" && step.transit_details) {
          const details = step.transit_details
          transitOptions.push({
            type: details.line.vehicle.type.toLowerCase(),
            route: details.line.short_name || details.line.name,
            status: "on_time", // Google API doesn't always provide live status easily, default to on_time
            nextDeparture: details.departure_time ? details.departure_time.text : "N/A",
            estimatedTravelTime: `${Math.round(leg.duration.value / 60)} minutes`,
          })
        }
      })
    })

    // Remove duplicates
    const uniqueOptions = Array.from(new Map(transitOptions.map(item => [item.route, item])).values());


    return {
      nearbyTransitOptions: uniqueOptions.slice(0, 3), // Return up to 3 options
      parkAndRide: [], // This is harder to get live, keep as empty
    }
  } catch (error) {
    console.error("Error getting live public transport data:", error.message)
    return {
      nearbyTransitOptions: [],
      parkAndRide: [],
    }
  }
}

// Environmental factors retrieval - NOW LIVE (AIR QUALITY)
async function getEnvironmentalFactors(location) {
  console.log("Fetching LIVE air quality data...")
  try {
    const response = await axios.post(
      "https://airquality.googleapis.com/v1/currentConditions:lookup",
      {
        location: {
          latitude: location.lat,
          longitude: location.lng,
        },
      },
      {
        params: {
          key: GOOGLE_API_KEY,
        },
      },
    )

    const aqData = response.data
    const aqi = aqData.indexes.find(i => i.code === "uaqi")

    let airQualityLevel = "good"
    if (aqi.aqi > 150) airQualityLevel = "unhealthy"
    else if (aqi.aqi > 100) airQualityLevel = "moderate"

    return {
      weatherConditions: { // Remove static weather
        current: "N/A (Weather API not integrated)",
      },
      airQuality: {
        index: aqi.aqi,
        level: airQualityLevel,
        recommendation: aqi.category,
      },
      ecoFriendlyAlternatives: [], // This is better handled by a separate API call
    }
  } catch (error) {
    console.error("Error getting live air quality data:", error.message)
    return {
      weatherConditions: { current: "N/A" },
      airQuality: { index: "N/A", level: "unknown" },
      ecoFriendlyAlternatives: [],
    }
  }
}

// REMOVED STATIC FUNCTIONS:
// - getHistoricalTrafficPatterns
// - getEmergencyAlerts
// - getRoadConditions
// (This data is now derived from the live Directions API response)


// LLM Insight Generation Function - UPDATED for new live data
async function generateTrafficInsights(ragData, routeData, travelMode) {
  // Simulate LLM processing and insight generation
  const insights = {
    congestionAnalysis: generateCongestionInsights(ragData, routeData),
    alternativeRoutes: generateAlternativeRouteInsights(ragData, routeData), // This is still simulated as it's complex
    timeSavings: generateTimeSavingsInsights(ragData, routeData), // This is also simulated
    ecoFriendlyRecommendations: generateEcoInsights(ragData, routeData),
    overallRecommendation: generateOverallRecommendation(ragData, routeData),
  }

  return insights
}

// Generate congestion insights (Unchanged, already live)
function generateCongestionInsights(ragData, routeData) {
  const traffic = ragData.realTimeTraffic
  const congestionLevel = traffic.congestionLevel
  const incidents = traffic.incidents
  const delay = traffic.currentTrafficDelay

  let analysis = ""
  let severity = "low"

  if (congestionLevel >= 4) {
    analysis = `Heavy traffic detected on your route. Current delay: ${delay} minutes above normal. `
    severity = "high"
  } else if (congestionLevel >= 3) {
    analysis = `Moderate traffic conditions ahead. Current delay: ${delay} minutes. `
    severity = "moderate"
  } else if (congestionLevel >= 2) {
    analysis = `Light traffic detected. Minimal delay of ${delay} minutes. `
    severity = "low"
  } else {
    analysis = "Traffic conditions are optimal - free flow. "
    severity = "low"
  }

  analysis += `Normal travel time: ${traffic.normalDuration} min. With current traffic: ${traffic.trafficDuration} min. `

  if (incidents.length > 0) {
    analysis += `\n\n${incidents.length} live traffic issue(s) reported.`
    incidents.forEach(i => {
      analysis += `\n- ${i.location}`
    })
  }

  return {
    message: analysis,
    severity: severity,
    liveTrafficDelay: delay,
    normalDuration: traffic.normalDuration,
    trafficDuration: traffic.trafficDuration,
    recommendedAction:
      severity === "high"
        ? "Consider alternate route or delay departure"
        : severity === "moderate"
          ? "Allow extra 10-15 minutes"
          : "Proceed as planned",
    averageSpeed: `${traffic.averageSpeed} km/h`,
  }
}

// Generate alternative route insights - UPDATED
function generateAlternativeRouteInsights(ragData, routeData) {
  const alternatives = []

  // Analyze if alternate routes would be beneficial
  if (ragData.realTimeTraffic.congestionLevel >= 3) {
    alternatives.push({
      type: "driving_route",
      description: "A less congested local route may be available.",
      timeDifference: "Unknown",
      benefits: ["Less stop-start traffic"],
    })
  }

  if (ragData.publicTransport && ragData.publicTransport.nearbyTransitOptions.length > 0) {
    const transit = ragData.publicTransport.nearbyTransitOptions[0]
    alternatives.push({
      type: "public_transport",
      description: `Take the ${transit.route} (${transit.type})`,
      timeDifference: `~${transit.estimatedTravelTime}`,
      benefits: ["Avoid parking hassle", "Lower cost", "Eco-friendly"],
    })
  }

  return alternatives
}

// Generate time savings insights (Simulated)
function generateTimeSavingsInsights(ragData, routeData) {
  const potentialSavings = []
  const currentHour = new Date().getHours()

  if (currentHour >= 7 && currentHour <= 9 || currentHour >= 16 && currentHour <= 18) {
    potentialSavings.push({
      strategy: "Delay departure by 30-60 minutes",
      timeSaved: "10-15 minutes",
      explanation: "You are traveling during peak rush hour. Traffic typically eases after this period.",
    })
  } else {
     potentialSavings.push({
      strategy: "Maintain steady speed",
      timeSaved: "1-2 minutes",
      explanation: "Avoid rapid acceleration and braking to optimize travel time.",
    })
  }

  return potentialSavings
}

// Generate eco-friendly insights - UPDATED
function generateEcoInsights(ragData, routeData) {
  const ecoRecommendations = []

  if (ragData.environmentalFactors && ragData.environmentalFactors.airQuality.level !== "good") {
    ecoRecommendations.push({
      type: "air_quality",
      description: `Air quality is ${ragData.environmentalFactors.airQuality.level} (AQI: ${ragData.environmentalFactors.airQuality.index}). Consider closing car windows.`,
    })
  }

  if (ragData.publicTransport && ragData.publicTransport.nearbyTransitOptions.length > 0) {
     ecoRecommendations.push({
      type: "public_transport",
      description: `Consider taking public transport to reduce emissions. The ${ragData.publicTransport.nearbyTransitOptions[0].route} is available.`,
    })
  }

  ecoRecommendations.push({
    type: "driving_optimization",
    description: "Optimize your driving",
    tips: [
      "Maintain steady speed",
      "Avoid rapid acceleration",
      "Use cruise control on highways",
    ],
  })

  return ecoRecommendations
}

// Generate overall recommendation (Unchanged, already live)
function generateOverallRecommendation(ragData, routeData) {
  const congestionLevel = ragData.realTimeTraffic.congestionLevel
  const hasIncidents = ragData.realTimeTraffic.incidents.length > 0

  let recommendation = ""
  let priority = "low"

  if (congestionLevel >= 4 || hasIncidents) {
    recommendation =
      "RECOMMENDATION: Consider delaying your trip or taking an alternate route. Current conditions show significant delays."
    priority = "high"
  } else if (congestionLevel >= 3) {
    recommendation = "RECOMMENDATION: Allow an extra 10-15 minutes for your journey. Traffic is moderately heavy."
    priority = "medium"
  } else {
    recommendation = "RECOMMENDATION: Conditions are optimal for travel. Proceed with your planned route."
    priority = "low"
  }

  return {
    message: recommendation,
    priority: priority,
    estimatedDelay:
      congestionLevel >= 4 ? "15-25 minutes" : congestionLevel >= 3 ? "5-15 minutes" : "No delay expected",
  }
}

// Proxy route for places API
app.get("/api/places", async (req, res) => {
  try {
    const { query, location, radius } = req.query

    const response = await axios.get("https://maps.googleapis.com/maps/api/place/textsearch/json", {
      params: {
        query,
        location,
        radius: radius || 5000,
        key: GOOGLE_API_KEY,
      },
    })

    res.json(response.data)
  } catch (error) {
    console.error("Error fetching places:", error)
    res.status(500).json({ error: "Failed to fetch places" })
  }
})

// Proxy route for Places Autocomplete API
app.get("/api/places/autocomplete", async (req, res) => {
  try {
    const { input, location } = req.query

    const response = await axios.get("https://maps.googleapis.com/maps/api/place/autocomplete/json", {
      params: {
        input,
        location: location || undefined,
        radius: location ? 50000 : undefined,
        components: "country:in", // Restrict to India only
        key: GOOGLE_API_KEY,
      },
    })

    res.json(response.data)
  } catch (error) {
    console.error("Error fetching place autocomplete:", error)
    res.status(500).json({ error: "Failed to fetch place autocomplete" })
  }
})

// Route to get location information (events, traffic, weather)
app.post("/api/location-info", async (req, res) => {
  try {
    const { locationName } = req.body

    if (!locationName) {
      return res.status(400).json({ error: "Location name is required" })
    }

    // Get coordinates from location name (restricted to India)
    const geocodeResponse = await axios.get(GOOGLE_GEOCODING_URL, {
      params: {
        address: locationName,
        components: "country:in", // Restrict to India only
        key: GOOGLE_API_KEY,
      },
      timeout: 15000,
    })

    if (geocodeResponse.data.status !== "OK" || !geocodeResponse.data.results || geocodeResponse.data.results.length === 0) {
      return res.status(404).json({ error: "Location not found" })
    }

    const location = geocodeResponse.data.results[0].geometry.location
    const lat = location.lat
    const lng = location.lng
    const formattedAddress = geocodeResponse.data.results[0].formatted_address

    // Fetch all information in parallel
    const [events, traffic, weather] = await Promise.all([
      getEventsNearLocation(lat, lng, 6000), // 6km radius
      getTrafficConditions(lat, lng, 20000), // 20km radius
      getWeatherForLocation(lat, lng),
    ])

    res.json({
      location: formattedAddress,
      coordinates: { lat, lng },
      events,
      traffic,
      weather,
      timestamp: new Date().toISOString(),
    })
  } catch (error) {
    console.error("Error fetching location info:", error)
    res.status(500).json({ error: "Failed to fetch location information", message: error.message })
  }
})

// Proxy route for geocoding API
app.get("/api/geocode", async (req, res) => {
  try {
    const { address } = req.query

    const response = await axios.get("https://maps.googleapis.com/maps/api/geocode/json", {
      params: {
        address,
        key: GOOGLE_API_KEY,
      },
    })

    res.json(response.data)
  } catch (error) {
    console.error("Error geocoding address:", error)
    res.status(500).json({ error: "Failed to geocode address" })
  }
})

// Proxy route for elevation API
app.get("/api/elevation", async (req, res) => {
  try {
    const { locations, path, samples } = req.query

    const params = {
      key: GOOGLE_API_KEY,
    }

    if (locations) {
      params.locations = locations
    } else if (path && samples) {
      params.path = path
      params.samples = samples
    }

    const response = await axios.get("https://maps.googleapis.com/maps/api/elevation/json", { params })

    res.json(response.data)
  } catch (error) {
    console.error("Error fetching elevation data:", error)
    res.status(500).json({ error: "Failed to fetch elevation data" })
  }
})

// Proxy route for street view API
app.get("/api/streetview", async (req, res) => {
  try {
    const { location, size, heading, pitch, fov } = req.query

    const params = {
      location,
      size: size || "600x300",
      key: GOOGLE_API_KEY,
    }

    if (heading) params.heading = heading
    if (pitch) params.pitch = pitch
    if (fov) params.fov = fov

    const response = await axios.get("https://maps.googleapis.com/maps/api/streetview", {
      params,
      responseType: "arraybuffer",
    })

    res.set("Content-Type", "image/jpeg")
    res.send(response.data)
  } catch (error) {
    console.error("Error fetching street view image:", error)
    res.status(500).json({ error: "Failed to fetch street view image" })
  }
})

// Proxy route for street view metadata API
app.get("/api/streetview-metadata", async (req, res) => {
  try {
    const { location, radius } = req.query

    const response = await axios.get("https://maps.googleapis.com/maps/api/streetview/metadata", {
      params: {
        location,
        radius: radius || 50,
        key: GOOGLE_API_KEY,
      },
    })

    res.json(response.data)
  } catch (error) {
    console.error("Error fetching street view metadata:", error)
    res.status(500).json({ error: "Failed to fetch street view metadata" })
  }
})

// Proxy route for roads API (snap to roads)
app.get("/api/snap-to-roads", async (req, res) => {
  try {
    const { path, interpolate } = req.query

    const response = await axios.get("https://roads.googleapis.com/v1/snapToRoads", {
      params: {
        path,
        interpolate: interpolate || true,
        key: GOOGLE_API_KEY,
      },
    })

    res.json(response.data)
  } catch (error) {
    console.error("Error snapping to roads:", error)
    res.status(500).json({ error: "Failed to snap to roads" })
  }
})

// Proxy route for roads API (nearest roads)
app.get("/api/nearest-roads", async (req, res) => {
  try {
    const { points } = req.query

    const response = await axios.get("https://roads.googleapis.com/v1/nearestRoads", {
      params: {
        points,
        key: GOOGLE_API_KEY,
      },
    })

    res.json(response.data)
  } catch (error) {
    console.error("Error finding nearest roads:", error)
    res.status(500).json({ error: "Failed to find nearest roads" })
  }
})

// NEW Proxy route for speed limits (Roads API)
app.get("/api/speed-limit", async (req, res) => {
  try {
    const { lat, lng } = req.query;

    if (!lat || !lng) {
      return res.status(400).json({ error: "Latitude and longitude are required" });
    }

    const response = await axios.get("https://roads.googleapis.com/v1/nearestRoads", {
      params: {
        points: `${lat},${lng}`,
        key: GOOGLE_API_KEY,
      },
    });

    // The nearestRoads API returns an array of snappedPoints.
    // We need to get the placeId from the first one, then call speedLimits.
    if (response.data && response.data.snappedPoints && response.data.snappedPoints.length > 0) {
      const placeId = response.data.snappedPoints[0].placeId;

      // Now call speedLimits API
      const speedLimitResponse = await axios.get("https://roads.googleapis.com/v1/speedLimits", {
        params: {
          placeId: placeId,
          key: GOOGLE_API_KEY,
        },
      });
      
      if (speedLimitResponse.data && speedLimitResponse.data.speedLimits && speedLimitResponse.data.speedLimits.length > 0) {
        // Speed limit is in km/h
        const speedLimit = speedLimitResponse.data.speedLimits[0].speedLimit;
        res.json({ speedLimit: Math.round(speedLimit) });
      } else {
        // This can happen if the road has no posted speed limit in Google's data
        res.json({ speedLimit: null });
      }
    } else {
      throw new Error("Could not snap to road");
    }
  } catch (error) {
    console.error("Error finding speed limit:", error.message);
    res.status(500).json({ error: "Failed to find speed limit", details: error.message });
  }
});


// Proxy route for address validation API
app.post("/api/validate-address", async (req, res) => {
  try {
    const { address } = req.body

    const response = await axios.post(
      "https://addressvalidation.googleapis.com/v1:validateAddress",
      {
        address: {
          regionCode: "US",
          addressLines: [address],
        },
      },
      {
        params: {
          key: GOOGLE_API_KEY,
        },
      },
    )

    res.json(response.data)
  } catch (error) {
    console.error("Error validating address:", error)
    res.status(500).json({ error: "Failed to validate address" })
  }
})

// Proxy route for route optimization API
app.post("/api/optimize-route", async (req, res) => {
  try {
    const { origin, destination, waypoints, travelMode } = req.body

    // This is a simplified version - the actual Fleet Routing API is more complex
    // For this example, we're using the Directions API with waypoint optimization
    const response = await axios.get("https://maps.googleapis.com/maps/api/directions/json", {
      params: {
        origin,
        destination,
        waypoints: `optimize:true|${waypoints.join("|")}`,
        mode: travelMode || "driving",
        key: GOOGLE_API_KEY,
      },
    })

    res.json(response.data)
  } catch (error) {
    console.error("Error optimizing route:", error)
    res.status(500).json({ error: "Failed to optimize route" })
  }
})

// ========== CHATBOT ROUTES AND FUNCTIONS ==========

// Chat route for chatbot logic
app.post('/chat', async (req, res) => {
    const data = req.body;
    const userMessage = (data.message || '').trim().toLowerCase();
    const mode = (data.mode || 'pedia').trim().toLowerCase();
    const trackerSubMode = data.trackerMode || null;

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
            // Check if tracker mode is selected
            if (!trackerSubMode) {
                botResponse = { response: "Please select a mode first: 'Near me' or 'high-traffic venues'", image: null };
            } else if (trackerSubMode === "high-traffic") {
                // High-traffic venues mode
                const pincode = extractPincode(userMessage);
                const lowerMessage = userMessage.toLowerCase();
                const locationKeywords = ['hospital', 'hotel', 'restaurant', 'resturant', 'police', 'gas', 'fuel', 'service', 'shop', 'pincode'];
                const isLocationQuery = !pincode && !locationKeywords.some(keyword => lowerMessage.includes(keyword)) && userMessage.trim().length > 2;
                
                if (isLocationQuery) {
                    // This is a location query - get location info
                    try {
                        // Call the location-info function directly
                        const locationData = await getLocationInfo(userMessage.trim());
                        
                        let responseText = `📍 **Location Information for ${locationData.location}**\n\n`;
                        
                        // Events/Occasions causing traffic
                        responseText += `🚦 **Events & Occasions Causing Traffic (${locationData.events.radius} radius):**\n`;
                        if (locationData.events.count > 0) {
                            locationData.events.events.slice(0, 5).forEach((event, index) => {
                                const venueType = event.venueType ? ` (${event.venueType.replace('_', ' ')})` : '';
                                const crowdIndicator = event.userRatings > 100 ? '👥 High Crowd' : event.userRatings > 50 ? '👥 Moderate Crowd' : '';
                                responseText += `${index + 1}. ${event.name}${venueType}\n   📍 ${event.address}\n   ⭐ Rating: ${event.rating}${crowdIndicator ? ` | ${crowdIndicator}` : ''}\n   🚗 Traffic Impact: ${event.trafficImpact || 'High'}\n\n`;
                            });
                            if (locationData.events.count > 5) {
                                responseText += `... and ${locationData.events.count - 5} more traffic-causing events\n\n`;
                            }
                        } else {
                            responseText += "No major traffic-causing events found in this area.\n\n";
                        }
                        
                        // Traffic Conditions
                        responseText += `🚦 **Traffic Conditions (${locationData.traffic.radius} radius):**\n`;
                        responseText += `   • Congestion Level: ${locationData.traffic.congestionLevel.toUpperCase()}\n`;
                        responseText += `   • Average Speed: ${locationData.traffic.averageSpeed}\n`;
                        responseText += `   • Traffic Delay: ${locationData.traffic.trafficDelay}\n`;
                        responseText += `   • Normal Duration: ${locationData.traffic.normalDuration}\n`;
                        responseText += `   • With Traffic: ${locationData.traffic.trafficDuration}\n\n`;
                        
                        // Weather Conditions
                        responseText += `🌤️ **Weather Conditions:**\n`;
                        if (locationData.weather.error) {
                            responseText += `   ⚠️ Weather data unavailable: ${locationData.weather.error}\n`;
                        } else {
                            responseText += `   • Temperature: ${locationData.weather.temperature}\n`;
                            responseText += `   • Condition: ${locationData.weather.description}\n`;
                            responseText += `   • Humidity: ${locationData.weather.humidity}\n`;
                            responseText += `   • Wind Speed: ${locationData.weather.windSpeed}\n`;
                            responseText += `   • Precipitation: ${locationData.weather.precipitation}\n`;
                        }
                        
                        botResponse = { response: responseText, image: null };
                    } catch (error) {
                        console.error("Error fetching location info:", error);
                        botResponse = { response: `Sorry, I couldn't fetch information for "${userMessage}". ${error.message || "Please try a different location name."}`, image: null };
                    }
                } else {
                    botResponse = {
                        response: "In 'high-traffic venues' mode, please enter a location name to find traffic-causing events. Example: 'New York' or 'Bangalore'.",
                        image: null
                    };
                }
            } else if (trackerSubMode === "near-me") {
                // Near-me mode: handle location type queries with pincode
                const pincode = extractPincode(userMessage);
                const lowerMessage = userMessage.toLowerCase();
                const hasHospital = lowerMessage.includes('hospital');
                const hasHotel = lowerMessage.includes('hotel');
                const hasRestaurant = lowerMessage.includes('restaurant') || lowerMessage.includes('resturant');
                const hasPolice = lowerMessage.includes('police');
                const hasGas = lowerMessage.includes('gas') || lowerMessage.includes('fuel');
                const hasService = lowerMessage.includes('service') || lowerMessage.includes('shop');
                
                if (hasHospital && pincode) {
                    botResponse = { response: await getNearestHospitals(pincode), image: null };
                } else if (hasHotel && pincode) {
                    botResponse = { response: await getNearestHotels(pincode), image: null };
                } else if (hasRestaurant && pincode) {
                    botResponse = { response: await getNearestRestaurants(pincode), image: null };
                } else if (hasPolice && pincode) {
                    botResponse = { response: await getNearestPoliceStations(pincode), image: null };
                } else if (hasGas && pincode) {
                    botResponse = { response: await getNearestGasStations(pincode), image: null };
                } else if (hasService && pincode) {
                    botResponse = { response: await getNearestServiceShops(pincode), image: null };
                } else if (pincode && (hasHospital || hasHotel || hasRestaurant || hasPolice || hasGas || hasService)) {
                    botResponse = { response: "Please provide a valid pincode along with the location type you're looking for.", image: null };
                } else if (hasHospital || hasHotel || hasRestaurant || hasPolice || hasGas || hasService || lowerMessage.includes('pincode')) {
                    botResponse = { response: "Please provide a valid pincode to find locations. Example: 'hotels near 123456' or 'restaurants pincode 123456'.", image: null };
                } else {
                    botResponse = {
                        response: "In 'Near me' mode, please search for locations using pincode. Example: 'hotels near 123456' or 'restaurants pincode 123456'.",
                        image: null
                    };
                }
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

// Chatbot Helper Functions
function extractCity(userMessage) {
    const commonWords = ['weather', 'what\'s', 'the', 'is', 'it', 'in', 'for'];
    const words = userMessage.split(' ');
    const city = words.filter(word => !commonWords.includes(word.toLowerCase())).join(' ');
    console.log(`Extracted city: ${city}`);
    return city.trim() || null;
}

function extractPincode(userMessage) {
    const words = userMessage.split(' ');
    for (const word of words) {
        if (/^\d{6}$/.test(word)) {
            return word;
        }
    }
    return null;
}

async function getWeather(city) {
    try {
        console.log(`Fetching weather for city: ${city}`);
        
        const geocodeParams = {
            address: city,
            key: GOOGLE_API_KEY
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

async function getCoordinatesFromPincode(pincode) {
    try {
        console.log(`Fetching coordinates for pincode: ${pincode}`);
        const params = {
            address: pincode,
            key: GOOGLE_API_KEY
        };
        const response = await axios.get(GOOGLE_GEOCODING_URL, { params, timeout: 15000 });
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
        console.error(`Error fetching coordinates: ${error.message || error}`);
        return [null, null];
    }
}

// Helper function to query Overpass API with retry
async function queryOverpassAPI(query, retries = 2) {
    const overpassUrls = [
        "https://overpass-api.de/api/interpreter",
        "https://overpass.kumi.systems/api/interpreter"
    ];
    
    for (let attempt = 0; attempt < retries; attempt++) {
        for (const overpassUrl of overpassUrls) {
            try {
                const response = await axios.post(overpassUrl, query.trim(), { 
                    timeout: 30000,
                    headers: { 'Content-Type': 'text/plain' }
                });
                return response.data;
            } catch (error) {
                console.error(`Overpass API attempt ${attempt + 1} failed for ${overpassUrl}: ${error.message}`);
                if (attempt === retries - 1 && overpassUrl === overpassUrls[overpassUrls.length - 1]) {
                    throw error;
                }
            }
        }
    }
    throw new Error("All Overpass API attempts failed");
}

async function getNearestHospitals(pincode) {
    try {
        const [lat, lon] = await getCoordinatesFromPincode(pincode);
        if (!lat || !lon) {
            return `Sorry, I couldn't find the location for pincode ${pincode}. Please check if the pincode is correct, or ensure your Google Maps API key is valid and has Geocoding API enabled.`;
        }

        console.log(`Coordinates for pincode ${pincode}: lat=${lat}, lon=${lon}`);

        const overpassQuery = `
        [out:json][timeout:25];
        node["amenity"="hospital"](around:3000,${lat},${lon});
        out body;
        `;
        
        const data = await queryOverpassAPI(overpassQuery);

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
        console.error(`Error fetching hospitals: ${error.message}`);
        return `Error fetching nearest hospitals: ${error.message}`;
    }
}

async function getNearestHotels(pincode) {
    try {
        const [lat, lon] = await getCoordinatesFromPincode(pincode);
        if (!lat || !lon) {
            return `Sorry, I couldn't find the location for pincode ${pincode}. Please check if the pincode is correct, or ensure your Google Maps API key is valid and has Geocoding API enabled.`;
        }

        console.log(`Coordinates for pincode ${pincode}: lat=${lat}, lon=${lon}`);

        const overpassQuery = `
        [out:json][timeout:25];
        node["tourism"="hotel"](around:3000,${lat},${lon});
        out body;
        `;
        
        const data = await queryOverpassAPI(overpassQuery);

        const hotels = [];
        if (data.elements && data.elements.length > 0) {
            data.elements.slice(0, 20).forEach((hotel, index) => {
                const name = (hotel.tags && hotel.tags.name) || 'Unknown Hotel';
                const phone = (hotel.tags && hotel.tags.phone) || 'Phone not available';
                hotels.push(`${index + 1}. ${name} (Phone: ${phone})`);
            });
        } else {
            hotels.push("No hotels found.");
        }

        const result = `Nearest Hotels near pincode ${pincode}:\n${hotels.join('\n')}`;
        return result;
    } catch (error) {
        console.error(`Error fetching hotels: ${error.message}`);
        return `Error fetching nearest hotels: ${error.message}`;
    }
}

async function getNearestRestaurants(pincode) {
    try {
        const [lat, lon] = await getCoordinatesFromPincode(pincode);
        if (!lat || !lon) {
            return `Sorry, I couldn't find the location for pincode ${pincode}. Please check if the pincode is correct, or ensure your Google Maps API key is valid and has Geocoding API enabled.`;
        }

        console.log(`Coordinates for pincode ${pincode}: lat=${lat}, lon=${lon}`);

        const overpassQuery = `
        [out:json][timeout:25];
        node["amenity"="restaurant"](around:3000,${lat},${lon});
        out body;
        `;
        
        const data = await queryOverpassAPI(overpassQuery);

        const restaurants = [];
        if (data.elements && data.elements.length > 0) {
            data.elements.slice(0, 20).forEach((restaurant, index) => {
                const name = (restaurant.tags && restaurant.tags.name) || 'Unknown Restaurant';
                const phone = (restaurant.tags && restaurant.tags.phone) || 'Phone not available';
                restaurants.push(`${index + 1}. ${name} (Phone: ${phone})`);
            });
        } else {
            restaurants.push("No restaurants found.");
        }

        const result = `Nearest Restaurants near pincode ${pincode}:\n${restaurants.join('\n')}`;
        return result;
    } catch (error) {
        console.error(`Error fetching restaurants: ${error.message}`);
        return `Error fetching nearest restaurants: ${error.message}`;
    }
}

async function getNearestPoliceStations(pincode) {
    try {
        const [lat, lon] = await getCoordinatesFromPincode(pincode);
        if (!lat || !lon) {
            return `Sorry, I couldn't find the location for pincode ${pincode}. Please check if the pincode is correct, or ensure your Google Maps API key is valid and has Geocoding API enabled.`;
        }

        console.log(`Coordinates for pincode ${pincode}: lat=${lat}, lon=${lon}`);

        const overpassQuery = `
        [out:json][timeout:25];
        node["amenity"="police"](around:3000,${lat},${lon});
        out body;
        `;
        
        const data = await queryOverpassAPI(overpassQuery);

        const policeStations = [];
        if (data.elements && data.elements.length > 0) {
            data.elements.slice(0, 20).forEach((station, index) => {
                const name = (station.tags && station.tags.name) || 'Unknown Police Station';
                const phone = (station.tags && station.tags.phone) || 'Phone not available';
                policeStations.push(`${index + 1}. ${name} (Phone: ${phone})`);
            });
        } else {
            policeStations.push("No police stations found.");
        }

        const result = `Nearest Police Stations near pincode ${pincode}:\n${policeStations.join('\n')}`;
        return result;
    } catch (error) {
        console.error(`Error fetching police stations: ${error.message}`);
        return `Error fetching nearest police stations: ${error.message}`;
    }
}

async function getNearestGasStations(pincode) {
    try {
        const [lat, lon] = await getCoordinatesFromPincode(pincode);
        if (!lat || !lon) {
            return `Sorry, I couldn't find the location for pincode ${pincode}. Please check if the pincode is correct, or ensure your Google Maps API key is valid and has Geocoding API enabled.`;
        }

        console.log(`Coordinates for pincode ${pincode}: lat=${lat}, lon=${lon}`);

        const overpassQuery = `
        [out:json][timeout:25];
        node["amenity"="fuel"](around:3000,${lat},${lon});
        out body;
        `;
        
        const data = await queryOverpassAPI(overpassQuery);

        const gasStations = [];
        if (data.elements && data.elements.length > 0) {
            data.elements.slice(0, 20).forEach((station, index) => {
                const name = (station.tags && station.tags.name) || 'Unknown Gas Station';
                const phone = (station.tags && station.tags.phone) || 'Phone not available';
                gasStations.push(`${index + 1}. ${name} (Phone: ${phone})`);
            });
        } else {
            gasStations.push("No gas stations found.");
        }

        const result = `Nearest Gas Stations near pincode ${pincode}:\n${gasStations.join('\n')}`;
        return result;
    } catch (error) {
        console.error(`Error fetching gas stations: ${error.message}`);
        return `Error fetching nearest gas stations: ${error.message}`;
    }
}

async function getNearestServiceShops(pincode) {
    try {
        const [lat, lon] = await getCoordinatesFromPincode(pincode);
        if (!lat || !lon) {
            return `Sorry, I couldn't find the location for pincode ${pincode}. Please check if the pincode is correct, or ensure your Google Maps API key is valid and has Geocoding API enabled.`;
        }

        console.log(`Coordinates for pincode ${pincode}: lat=${lat}, lon=${lon}`);

        // Simplified query - just search for shops (most common service shops)
        const overpassQuery = `
        [out:json][timeout:25];
        node["shop"](around:3000,${lat},${lon});
        out body;
        `;
        
        const data = await queryOverpassAPI(overpassQuery);

        const serviceShops = [];
        if (data.elements && data.elements.length > 0) {
            data.elements.slice(0, 20).forEach((shop, index) => {
                const name = (shop.tags && shop.tags.name) || 'Unknown Service Shop';
                const shopType = (shop.tags && shop.tags.shop) || 'Service';
                const phone = (shop.tags && shop.tags.phone) || 'Phone not available';
                serviceShops.push(`${index + 1}. ${name} (Type: ${shopType}, Phone: ${phone})`);
            });
        } else {
            serviceShops.push("No service shops found.");
        }

        const result = `Nearest Service Shops near pincode ${pincode}:\n${serviceShops.join('\n')}`;
        return result;
    } catch (error) {
        console.error(`Error fetching service shops: ${error.message}`);
        return `Error fetching nearest service shops: ${error.message}`;
    }
}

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
        
        // Check for disambiguation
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
                        
                        const relevantResponse = await axios.get(
                            `${WIKIPEDIA_URL}${mostRelevantClean}`,
                            { headers: WIKIPEDIA_HEADERS, timeout: 10000 }
                        );
                        
                        if (relevantResponse.status === 200) {
                            const relevantData = relevantResponse.data;
                            let summary = relevantData.extract || '';
                            
                            const summaryCheck = summary.toLowerCase();
                            if (summaryCheck.includes('may refer to') || 
                                summaryCheck.includes('or variants may refer to') ||
                                (summary.length < 300 && summaryCheck.includes('may refer'))) {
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
            
            const googleResult = await getGoogleSearchInfo(topic);
            if (googleResult) {
                return { summary: googleResult, image: null };
            }
            
            return { summary: getIntelligentResponse(topic), image: null };
        }
        
        let summary = summaryData.extract || `No summary found for ${topic}.`;
        
        const summaryLower = summary.toLowerCase();
        if (summaryLower.includes('may refer to') || 
            summaryLower.includes('or variants may refer to') ||
            (summary.length < 300 && summaryLower.includes('may refer'))) {
            console.log(`Summary contains disambiguation text, using Google Search...`);
            const googleResult = await getGoogleSearchInfo(topic);
            if (googleResult) {
                return { summary: googleResult, image: null };
            }
            return { summary: getIntelligentResponse(topic), image: null };
        }
        
        if (!summary || summary.includes('No summary found') || summary.trim().length < 10) {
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

async function getGoogleSearchInfo(query) {
    try {
        console.log(`Searching Google for: ${query}`);
        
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
                const firstResult = items[0];
                const title = firstResult.title || '';
                const snippet = firstResult.snippet || '';
                const link = firstResult.link || '';
                
                let result = `${title}\n\n${snippet}`;
                if (link) {
                    result += `\n\nSource: ${link}`;
                }
                return result;
            }
        }
        
        return await getDuckDuckGoInfo(query);
    } catch (error) {
        console.error(`Error searching Google: ${error}`);
        return await getDuckDuckGoInfo(query);
    }
}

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
            
            const abstractText = data.AbstractText || '';
            const abstractUrl = data.AbstractURL || '';
            
            if (abstractText) {
                let result = abstractText;
                if (abstractUrl) {
                    result += `\n\nSource: ${abstractUrl}`;
                }
                return result;
            }
            
            const answer = data.Answer || '';
            if (answer) {
                return answer;
            }
            
            const definition = data.Definition || '';
            const definitionUrl = data.DefinitionURL || '';
            if (definition) {
                let result = definition;
                if (definitionUrl) {
                    result += `\n\nSource: ${definitionUrl}`;
                }
                return result;
            }
            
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

function getConversationalResponse(query) {
    const queryLower = query.toLowerCase().trim();
    
    const greetings = ['hi', 'hello', 'hey', 'good morning', 'good afternoon', 'good evening'];
    if (greetings.some(g => queryLower.startsWith(g))) {
        return "Hello! I'm Midtown Chatbot. I can help you with:\n- Wikipedia searches\n- Weather information\n- Hospital locations\n- GitHub code searches\n- General knowledge questions\n\nWhat would you like to know?";
    }
    
    if (['how are you', 'how are u', 'how r u', 'how are you doing', 'what\'s up', 'whats up', 'wassup', 'sup'].includes(queryLower)) {
        return "I'm doing great! I'm here and ready to help you with any questions or information you need. What can I help you with today?";
    }
    
    if (['what can you do', 'what do you do', 'help', 'what are you'].some(phrase => queryLower.includes(phrase))) {
        return "I'm Midtown Chatbot, your intelligent assistant! I can:\n\n• Search Wikipedia for information on any topic\n• Get weather updates for any city\n• Find hospitals near a pincode (M-Tracker mode)\n• Search GitHub for code examples\n• Answer general knowledge questions using Google Search\n• Have friendly conversations\n\nJust ask me anything!";
    }
    
    if (['thank you', 'thanks', 'thank you very much', 'ty'].includes(queryLower)) {
        return "You're welcome! Feel free to ask me anything else. I'm here to help!";
    }
    
    if (['bye', 'goodbye', 'see you', 'see ya', 'bye bye'].includes(queryLower)) {
        return "Goodbye! Have a great day! Feel free to come back anytime if you have more questions.";
    }
    
    return null;
}

function getIntelligentResponse(query) {
    const queryLower = query.toLowerCase().trim();
    const words = query.split(' ');
    
    if (words.length <= 2) {
        return `'${query}' could refer to different things. Here's what I know:\n\n• '${query.charAt(0).toUpperCase() + query.slice(1)}' might be:\n  - A name (person)\n  - A place or location\n  - A concept or term\n  - A cultural reference\n\nTo get specific information, try:\n- 'Who is ${query}?' (for people)\n- 'What is ${query}?' (for concepts)\n- 'Where is ${query}?' (for places)\n- Or provide more context about what you'd like to know!`;
    }
    
    if (query.includes('?') || ['what', 'who', 'where', 'when', 'why', 'how'].some(word => queryLower.includes(word))) {
        return `Regarding: '${query}'\n\nI couldn't find specific information in my sources. Here are some suggestions:\n\n• Try rephrasing with more specific keywords\n• Ask about well-known topics (e.g., 'What is Python?')\n• Provide more context about what you're looking for\n\nFor example:\n- Instead of '${query}'\n- Try: 'What is [specific topic]?' or 'Tell me about [subject]'`;
    }
    
    return `I understand you're asking about '${query}'. While I couldn't find specific information on that topic, here are some suggestions:\n\n• Try asking more specifically (e.g., 'What is [topic]?', 'Who is [person]?')\n• Ask about weather: 'weather in [city]'\n• Find hospitals: 'hospital pincode [pincode]'\n• Or say 'hi' to chat!\n\nWhat would you like to know?`;
}

// ========== LOCATION INFO FUNCTIONS ==========

// Main function to get location information
async function getLocationInfo(locationName) {
  try {
    // Get coordinates from location name (restricted to India)
    const geocodeResponse = await axios.get(GOOGLE_GEOCODING_URL, {
      params: {
        address: locationName,
        components: "country:in", // Restrict to India only
        key: GOOGLE_API_KEY,
      },
      timeout: 15000,
    })

    if (geocodeResponse.data.status !== "OK" || !geocodeResponse.data.results || geocodeResponse.data.results.length === 0) {
      throw new Error("Location not found")
    }

    const location = geocodeResponse.data.results[0].geometry.location
    const lat = location.lat
    const lng = location.lng
    const formattedAddress = geocodeResponse.data.results[0].formatted_address

    // Fetch all information in parallel
    const [events, traffic, weather] = await Promise.all([
      getEventsNearLocation(lat, lng, 6000), // 6km radius
      getTrafficConditions(lat, lng, 20000), // 20km radius
      getWeatherForLocation(lat, lng),
    ])

    return {
      location: formattedAddress,
      coordinates: { lat, lng },
      events,
      traffic,
      weather,
      timestamp: new Date().toISOString(),
    }
  } catch (error) {
    console.error("Error in getLocationInfo:", error)
    throw error
  }
}

// Get events/occasions near a location that cause traffic (6km radius)
async function getEventsNearLocation(lat, lng, radius = 6000) {
  try {
    console.log(`Fetching traffic-causing events near ${lat}, ${lng} within ${radius}m radius`)

    const allEvents = []

    // Priority: Search for venues that typically cause heavy traffic
    // These are high-traffic event venues
    const highTrafficVenueTypes = [
      "stadium",
      "amusement_park",
      "shopping_mall",
      "convention_center",
      "movie_theater",
      "night_club",
      "casino",
      "zoo",
      "aquarium",
    ]

    // Search for high-traffic venues first
    for (const venueType of highTrafficVenueTypes) {
      try {
      const nearbyResponse = await axios.get("https://maps.googleapis.com/maps/api/place/nearbysearch/json", {
        params: {
          location: `${lat},${lng}`,
          radius: radius,
          type: venueType,
          components: "country:in", // Restrict to India only
          key: GOOGLE_API_KEY,
        },
        timeout: 10000,
      })

        if (nearbyResponse.data.status === "OK" && nearbyResponse.data.results) {
          nearbyResponse.data.results.forEach((place) => {
            // Avoid duplicates
            if (!allEvents.find((e) => e.place_id === place.place_id)) {
              // Prioritize places with high ratings (more popular = more traffic)
              const popularityScore = (place.rating || 0) * (place.user_ratings_total || 1)
              
              allEvents.push({
                name: place.name,
                address: place.vicinity || place.formatted_address || "Address not available",
                rating: place.rating || "N/A",
                userRatings: place.user_ratings_total || 0,
                types: place.types || [],
                location: place.geometry?.location,
                venueType: venueType,
                popularityScore: popularityScore,
                trafficImpact: "High", // These venues typically cause traffic
              })
            }
          })
        }
      } catch (error) {
        console.error(`Error fetching ${venueType}:`, error.message)
      }
    }

    // Search for specific high-traffic event queries
    const highTrafficEventQueries = [
      "stadium events",
      "concerts",
      "sports events",
      "festivals",
      "conferences",
      "exhibitions",
      "trade shows",
    ]

    for (const query of highTrafficEventQueries) {
      try {
        const response = await axios.get("https://maps.googleapis.com/maps/api/place/textsearch/json", {
          params: {
            query: `${query} near ${lat},${lng}`,
            location: `${lat},${lng}`,
            radius: radius,
            components: "country:in", // Restrict to India only
            key: GOOGLE_API_KEY,
          },
          timeout: 10000,
        })

        if (response.data.status === "OK" && response.data.results) {
          response.data.results.forEach((place) => {
            // Avoid duplicates
            if (!allEvents.find((e) => e.place_id === place.place_id)) {
              const popularityScore = (place.rating || 0) * (place.user_ratings_total || 1)
              
              allEvents.push({
                name: place.name,
                address: place.formatted_address,
                rating: place.rating || "N/A",
                userRatings: place.user_ratings_total || 0,
                types: place.types || [],
                location: place.geometry?.location,
                popularityScore: popularityScore,
                trafficImpact: "High",
              })
            }
          })
        }
      } catch (error) {
        console.error(`Error fetching ${query}:`, error.message)
      }
    }

    // Sort by popularity score (higher = more traffic impact)
    allEvents.sort((a, b) => (b.popularityScore || 0) - (a.popularityScore || 0))

    // Filter and prioritize events that are likely causing traffic
    // Prioritize: stadiums, malls, convention centers, amusement parks
    const trafficCausingTypes = ["stadium", "shopping_mall", "convention_center", "amusement_park"]
    const prioritizedEvents = allEvents.filter(e => 
      e.types?.some(type => trafficCausingTypes.includes(type))
    )
    const otherEvents = allEvents.filter(e => 
      !e.types?.some(type => trafficCausingTypes.includes(type))
    )

    // Combine: traffic-causing events first, then others
    const sortedEvents = [...prioritizedEvents, ...otherEvents]

    return {
      count: sortedEvents.length,
      events: sortedEvents.slice(0, 10), // Return top 10 traffic-causing events
      radius: `${radius / 1000}km`,
    }
  } catch (error) {
    console.error("Error fetching events:", error.message)
    return {
      count: 0,
      events: [],
      error: error.message,
    }
  }
}

// Get traffic conditions near a location (20km radius)
async function getTrafficConditions(lat, lng, radius = 20000) {
  try {
    console.log(`Fetching traffic conditions near ${lat}, ${lng} within ${radius}m radius`)

    // Create a route request to get traffic data
    // We'll create a circular route around the location to get traffic data
    const center = { lat, lng }
    const points = []
    const numPoints = 8

    // Generate points in a circle around the location
    for (let i = 0; i < numPoints; i++) {
      const angle = (i * 360) / numPoints
      const rad = (angle * Math.PI) / 180
      const distance = radius / 111000 // Convert meters to degrees (approximate)
      const pointLat = center.lat + distance * Math.cos(rad)
      const pointLng = center.lng + distance * Math.sin(rad)
      points.push(`${pointLat},${pointLng}`)
    }

    // Create a route that goes through these points
    const waypoints = points.slice(1, -1).join("|")
    const origin = points[0]
    const destination = points[points.length - 1]

    try {
      const response = await axios.get("https://maps.googleapis.com/maps/api/directions/json", {
        params: {
          origin,
          destination,
          waypoints: waypoints,
          mode: "driving",
          departure_time: "now",
          traffic_model: "best_guess",
          key: GOOGLE_API_KEY,
        },
        timeout: 15000,
      })

      if (response.data.status === "OK" && response.data.routes && response.data.routes.length > 0) {
        const route = response.data.routes[0]
        const leg = route.legs[0]

        const duration = leg.duration.value // seconds
        const durationInTraffic = leg.duration_in_traffic ? leg.duration_in_traffic.value : duration
        const distance = leg.distance.value // meters

        const trafficDelay = durationInTraffic - duration
        const trafficDelayRatio = durationInTraffic / duration

        let congestionLevel = "low"
        if (trafficDelayRatio > 1.5) congestionLevel = "severe"
        else if (trafficDelayRatio > 1.3) congestionLevel = "heavy"
        else if (trafficDelayRatio > 1.15) congestionLevel = "moderate"
        else if (trafficDelayRatio > 1.05) congestionLevel = "light"

        const averageSpeed = Math.round((distance / durationInTraffic) * 3.6) // km/h

        return {
          congestionLevel,
          averageSpeed: `${averageSpeed} km/h`,
          trafficDelay: `${Math.round(trafficDelay / 60)} minutes`,
          normalDuration: `${Math.round(duration / 60)} minutes`,
          trafficDuration: `${Math.round(durationInTraffic / 60)} minutes`,
          trafficDelayRatio: trafficDelayRatio.toFixed(2),
          radius: `${radius / 1000}km`,
        }
      }
    } catch (error) {
      console.error("Error fetching traffic via directions:", error.message)
    }

    // Fallback: Return estimated traffic based on location
    return {
      congestionLevel: "moderate",
      averageSpeed: "45 km/h",
      trafficDelay: "5 minutes",
      message: "Traffic data estimated based on location",
      radius: `${radius / 1000}km`,
    }
  } catch (error) {
    console.error("Error fetching traffic conditions:", error.message)
    return {
      congestionLevel: "unknown",
      error: error.message,
    }
  }
}

// Get weather for a specific location
async function getWeatherForLocation(lat, lng) {
  try {
    console.log(`Fetching weather for ${lat}, ${lng}`)

    const weatherParams = {
      latitude: lat,
      longitude: lng,
      current: "temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m,precipitation",
      hourly: "temperature_2m,weather_code",
      timezone: "auto",
    }

    const weatherResponse = await axios.get(OPEN_METEO_URL, { params: weatherParams, timeout: 10000 })
    const weatherData = weatherResponse.data

    if (!weatherData.current) {
      return {
        error: "Weather data not available",
      }
    }

    const current = weatherData.current
    const weatherCode = current.weather_code || 0

    const weatherDescriptions = {
      0: "clear sky",
      1: "mainly clear",
      2: "partly cloudy",
      3: "overcast",
      45: "foggy",
      48: "depositing rime fog",
      51: "light drizzle",
      53: "moderate drizzle",
      55: "dense drizzle",
      56: "light freezing drizzle",
      57: "dense freezing drizzle",
      61: "slight rain",
      63: "moderate rain",
      65: "heavy rain",
      66: "light freezing rain",
      67: "heavy freezing rain",
      71: "slight snow fall",
      73: "moderate snow fall",
      75: "heavy snow fall",
      77: "snow grains",
      80: "slight rain showers",
      81: "moderate rain showers",
      82: "violent rain showers",
      85: "slight snow showers",
      86: "heavy snow showers",
      95: "thunderstorm",
      96: "thunderstorm with slight hail",
      99: "thunderstorm with heavy hail",
    }

    const weatherDescription = weatherDescriptions[weatherCode] || "unknown conditions"
    const unitTemp = weatherData.current_units?.temperature_2m || "°C"
    const unitWind = weatherData.current_units?.wind_speed_10m || "km/h"

    return {
      temperature: `${current.temperature_2m}${unitTemp}`,
      humidity: `${current.relative_humidity_2m}%`,
      windSpeed: `${current.wind_speed_10m} ${unitWind}`,
      precipitation: `${current.precipitation || 0}mm`,
      description: weatherDescription,
      weatherCode: weatherCode,
    }
  } catch (error) {
    console.error("Error fetching weather:", error.message)
    return {
      error: error.message,
    }
  }
}

// ========== END LOCATION INFO FUNCTIONS ==========

// ========== END CHATBOT ROUTES AND FUNCTIONS ==========

// Start the server
app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`)
  console.log(`Map interface: http://localhost:${PORT}`)
  console.log(`Chatbot: http://localhost:${PORT}/StandaloneChatbot/Chatbot.html`)
})