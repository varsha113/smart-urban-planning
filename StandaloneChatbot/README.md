# Midtown Chatbot - Standalone Version

A fully standalone, intelligent chatbot application with two modes:
- **M-Pedia**: Wikipedia searches, weather, GitHub code search, and general knowledge via Google Search
- **M-Tracker**: Hospital tracking by pincode

## Features

- ✅ **Standalone** - No dependencies on other projects
- ✅ **Two Modes**: Switch between M-Pedia and M-Tracker
- ✅ **Weather Information**: Using Google Maps API + Open-Meteo
- ✅ **Wikipedia Search**: Get information and images (with automatic disambiguation handling)
- ✅ **Google Search Integration**: Answers ANY query using Google Custom Search API
- ✅ **DuckDuckGo Fallback**: Free alternative when Google Search not configured
- ✅ **Hospital Tracking**: Find hospitals near a pincode
- ✅ **GitHub Code Search**: Search for code examples
- ✅ **Conversational**: Handles greetings, "how are you", etc.
- ✅ **Dark Mode**: Toggle dark/light theme
- ✅ **Modern UI**: Beautiful and responsive design
- ✅ **Always Answerable**: Never shows "I couldn't find" - always provides helpful responses

## Quick Start

### Prerequisites

- Python 3.7 or higher
- Google Maps API Key (for weather and location services)

### Installation

1. **Install Python dependencies:**
   ```bash
   cd /Users/kaushikrm/Documents/Chatbot/StandaloneChatbot
   pip install -r requirements.txt
   ```

2. **Configure API Keys (Optional but Recommended):**
   ```bash
   # Create .env file
   # Add your API keys:
   ```
   
   ```env
   # Google Maps API Key (Required for weather and location)
   GOOGLE_MAPS_API_KEY=your_google_maps_api_key_here
   
   # Google Custom Search (Optional - for enhanced search results)
   # Get from: https://programmablesearchengine.google.com/
   GOOGLE_SEARCH_API_KEY=your_google_search_api_key_here
   GOOGLE_SEARCH_ENGINE_ID=your_search_engine_id_here
   
   # GitHub Token (Optional - for code search)
   GITHUB_API_KEY=your_github_token_here
   ```

3. **Run the Server:**
   ```bash
   python3 app.py
   ```

4. **Open in Browser:**
   - Navigate to: http://localhost:5000
   - The chatbot will be ready to use!

## API Configuration

### Google Maps API Key (Required)

1. Go to https://console.cloud.google.com/
2. Create a new project or select an existing one
3. Enable the **Geocoding API**
4. Go to "Credentials" and create an API key
5. Add the key to your `.env` file

### Google Custom Search API (Optional - Recommended for Best Results)

For enhanced search results when Wikipedia fails:

1. Go to https://programmablesearchengine.google.com/
2. Click "Add" to create a new search engine
3. Enter any website or leave blank for web-wide search
4. Note your **Search Engine ID** (CX)
5. Get API key from https://console.cloud.google.com/apis/credentials
6. Enable "Custom Search API"
7. Add both to `.env` file:
   ```
   GOOGLE_SEARCH_API_KEY=your_key_here
   GOOGLE_SEARCH_ENGINE_ID=your_engine_id_here
   ```

**Note:** If Google Custom Search is not configured, the chatbot uses DuckDuckGo (free, no setup needed) as a fallback.

### GitHub Token (Optional)

Only needed if you want to use the code search feature.

1. Go to https://github.com/settings/tokens
2. Generate a new token with `public_repo` scope
3. Add to `.env` file

## How to Use

### M-Pedia Mode (Default)
- **Wikipedia**: Just type any topic (e.g., "india", "python")
- **Weather**: Type "weather in [city]" (e.g., "weather in mumbai")
- **Code Search**: Type "code [query]" or "github [query]"
- **Images**: Type "image [topic]" to get Wikipedia images
- **Any Query**: The chatbot uses Google Search for queries Wikipedia can't answer!

### M-Tracker Mode
- **Hospitals**: Type "hospital pincode [6-digit pincode]" (e.g., "hospital pincode 560073")

### Features
- **Dark Mode**: Click the 🌓 button in the sidebar
- **New Chat**: Click the refresh button to start a new conversation
- **Mode Switch**: Toggle between M-Pedia and M-Tracker using the switch in the sidebar

## Smart Features

### Automatic Disambiguation Handling
- When Wikipedia shows "X may refer to:" or disambiguation pages
- Automatically finds and shows the most relevant result
- Falls back to Google Search if needed

### Always Answerable
- Wikipedia → Google Search → DuckDuckGo → Intelligent responses
- Never shows "I couldn't find" without trying alternatives
- Provides helpful suggestions for ambiguous queries

### Conversational Queries
- Handles "how are you", "hi", "what's up", etc.
- Friendly, contextual responses

## File Structure

```
StandaloneChatbot/
├── app.py                 # Flask server
├── Chatbot.html          # Main HTML file
├── chatbotstyle.css      # Styling
├── MIDTOWN.jpg          # Logo/icon
├── requirements.txt      # Python dependencies
├── .env                  # API keys (create this)
└── README.md            # This file
```

## Troubleshooting

### "Request Denied" Error
- Check your Google Maps API key is correct
- Make sure Geocoding API is enabled in Google Cloud Console
- Ensure billing is enabled if required

### Server Won't Start
- Make sure port 5000 is not in use
- Check Python version: `python --version` (should be 3.7+)
- Install dependencies: `pip install -r requirements.txt`

### Wikipedia 403 Errors
- These should be fixed with User-Agent headers
- If issues persist, wait a few minutes and try again (rate limiting)

### Can't Find Information
- The chatbot automatically uses Google Search when Wikipedia fails
- If Google Search is not configured, it uses DuckDuckGo (free)
- Configure Google Custom Search API for best results

## Development

### Running in Debug Mode
The server runs in debug mode by default. To disable:
- Edit `app.py` and change `debug=True` to `debug=False` in the last line

### Changing Port
Edit the last line in `app.py`:
```python
app.run(host='127.0.0.1', port=5000, debug=True)
```

## License

Copyright © 2024 Midtown Chatbot

## Support

For issues or questions:
- Check the troubleshooting section
- Verify your API keys are configured correctly
- Make sure all dependencies are installed
