# Quick Start Guide

## Step 1: Install Dependencies

```bash
cd /Users/kaushikrm/Documents/Chatbot/StandaloneChatbot
pip install -r requirements.txt
```

Or if using pip3:
```bash
pip3 install -r requirements.txt
```

## Step 2: Configure API Keys (Optional)

Create a `.env` file in the StandaloneChatbot folder:

```env
GOOGLE_MAPS_API_KEY=your_google_maps_api_key_here
GITHUB_API_KEY=your_github_token_here
```

If you don't create a `.env` file, the app will use default keys (may not work).

## Step 3: Run the Server

```bash
python app.py
```

Or:
```bash
python3 app.py
```

## Step 4: Open in Browser

Navigate to: **http://localhost:5000**

That's it! The chatbot is ready to use.

---

## Getting Your Google Maps API Key

1. Go to https://console.cloud.google.com/
2. Create a project
3. Enable **Geocoding API**
4. Create an API key
5. Copy it to your `.env` file

## Features to Try

- **Wikipedia**: Type "india" or "python"
- **Weather**: Type "weather in mumbai"
- **Hospitals**: Switch to M-Tracker mode, type "hospital pincode 560073"
- **Dark Mode**: Click the 🌓 button

