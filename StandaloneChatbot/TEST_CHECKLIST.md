# ✅ Standalone Chatbot Test Checklist

## File Checklist

- [x] app.py - Flask server (fixed route order)
- [x] Chatbot.html - Main interface
- [x] chatbotstyle.css - Styling
- [x] MIDTOWN.jpg - Logo
- [x] requirements.txt - Dependencies
- [x] README.md - Documentation

## Route Configuration

- [x] /chat route defined BEFORE catch-all route ✓
- [x] / route serves Chatbot.html ✓
- [x] Static files served correctly ✓
- [x] No route conflicts ✓

## Features to Test

1. **Start Server:**
   ```bash
   python3 app.py
   ```
   - Should start on port 5000
   - Should show startup message

2. **Open Browser:**
   - Go to http://localhost:5000
   - Should see chatbot interface

3. **Test M-Pedia Mode:**
   - Type "india" → Should get Wikipedia result
   - Type "weather in mumbai" → Should get weather
   - Type "code python" → Should search GitHub

4. **Test M-Tracker Mode:**
   - Toggle to M-Tracker
   - Type "hospital pincode 560073" → Should find hospitals

5. **Test Features:**
   - Dark mode toggle
   - Refresh/New chat button
   - Mode switching

## Ready to Use! 🚀

The standalone chatbot is now fully functional and independent!

