/* eslint-disable no-undef */
// @ts-ignore - google and lucide are loaded from external CDN scripts
/* global google, lucide */

var google, lucide

// --- SHARED MAP VARIABLES ---
let map
let travelerMap
let directionsService
let directionsRenderer
let trafficLayer
let placesService
let geocoder
let elevationService
let streetViewService
let streetViewPanorama
let currentPosition
let currentRoute = null
let currentRoutePolylines = []
let debugMode = false
let routesFetched = false

// --- PHASE 1: SIMULATION VARIABLES ---
let navigationActive = false // Tracks if simulation is running
let navigationPaused = false
let navigationMarker = null // The marker on the MAIN map (top)
let navigationPath = [] // The full path of the current route
let navigationStepIndex = 0
let navigationPathIndex = 0
let navigationInterval = null // The `setInterval` for the simulation
let navigationStartTime = null

// --- PHASE 2: LIVE NAVIGATION VARIABLES ---
let liveNavigationActive = false // Tracks if we are in live GPS mode
let liveLocationWatchId = null // ID for navigator.geolocation.watchPosition
let travelerMarker = null // The marker on the TRAVELER map (bottom)
let travelerPolyline = null // The route polyline on the TRAVELER map
let deviceCompassHeading = 0 // NEW: Stores the device's compass heading
let lastCompassUpdateTime = 0 // NEW: For throttling compass updates
let lastSpeedLimitCheckTime = 0 // NEW: For throttling speed limit checks

// --- RAG & AI VARIABLES ---
let smartTrafficEnabled = true
let smartTrafficData = null
let ragUpdateInterval = null
let analysisCompleteTime = null
const navigationStartDelay = 500 // Wait 0.5 seconds before starting sim

// Initialize the map
function initMap() {
  // Show loading indicator
  showLoading()
  logDebug("Initializing map...")

  // Try to get user's current location
  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        currentPosition = {
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        }
        logDebug("Got current position:", currentPosition)
        initializeMap(currentPosition)
      },
      (error) => {
        logDebug("Geolocation error:", error)
        // Default to New York if geolocation fails
        currentPosition = { lat: 40.7128, lng: -74.006 }

        initializeMap(currentPosition)
      },
    )
  } else {
    logDebug("Geolocation not supported")
    // Default to New York if geolocation is not supported
    currentPosition = { lat: 40.7128, lng: -74.006 }
    initializeMap(currentPosition)
  }
}

// Initialize the map with the given position
function initializeMap(position) {
  logDebug("Initializing map with position:", position)

  // Create the map
  map = new google.maps.Map(document.getElementById("map"), {
    center: position,
    zoom: 13,
    mapTypeId: google.maps.MapTypeId.ROADMAP,
    zoomControl: false,
    mapTypeControl: false,
    streetViewControl: true,
    fullscreenControl: false,
    styles: [
      {
        featureType: "water",
        elementType: "geometry",
        stylers: [{ color: "#e9e9e9" }, { lightness: 17 }],
      },
      {
        featureType: "landscape",
        elementType: "geometry",
        stylers: [{ color: "#f5f5f5" }, { lightness: 20 }],
      },
    ],
  })

  // Initialize services
  directionsService = new google.maps.DirectionsService()
  directionsRenderer = new google.maps.DirectionsRenderer({
    map: map,
    suppressMarkers: false,
    polylineOptions: {
      strokeColor: "#1a73e8",
      strokeWeight: 5,
    },
  })

  // Explicitly set the map on the renderer
  directionsRenderer.setMap(map)

  trafficLayer = new google.maps.TrafficLayer()
  placesService = new google.maps.places.PlacesService(map)
  geocoder = new google.maps.Geocoder()
  elevationService = new google.maps.ElevationService()
  streetViewService = new google.maps.StreetViewService()

  // Initialize Street View
  streetViewPanorama = new google.maps.StreetViewPanorama(document.getElementById("streetview"), {
    position: position,
    pov: { heading: 0, pitch: 0 },
    zoom: 1,
    visible: false,
  })

  // Add a marker for current position
  new google.maps.Marker({
    position: position,
    map: map,
    title: "Your Location",
    icon: {
      path: google.maps.SymbolPath.CIRCLE,
      scale: 10,

      fillColor: "#4285F4",
      fillOpacity: 1,
      strokeColor: "#ffffff",
      strokeWeight: 2,
    },
  })

  // Set up event listeners
  setupEventListeners()

  // Initialize sidebar functionality
  initSidebarFunctionality()

  // Hide loading indicator
  hideLoading()
  logDebug("Map initialization complete")
}

// Set up event listeners
function setupEventListeners() {
  logDebug("Setting up event listeners")

  // Zoom controls
  document.getElementById("zoom-in").addEventListener("click", () => {
    map.setZoom(map.getZoom() + 1)
  })

  document.getElementById("zoom-out").addEventListener("click", () => {
    map.setZoom(map.getZoom() - 1)
  })

  // Layers button
  document.getElementById("layers-btn").addEventListener("click", () => {
    const layersMenu = document.getElementById("layers-menu")
    layersMenu.classList.toggle("active")
  })

  // Layer options
  document.querySelectorAll(".layer-option").forEach((option) => {
    option.addEventListener("click", () => {
      const layer = option.getAttribute("data-layer")
      const checkbox = option.querySelector(".layer-checkbox")

      checkbox.classList.toggle("checked")

      toggleLayer(layer, checkbox.classList.contains("checked"))
    })
  })

  // Close layers menu when clicking outside
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#layers-menu") && !e.target.closest("#layers-btn")) {
      document.getElementById("layers-menu").classList.remove("active")
    }
  })

  // Toggle sections
  document.getElementById("toggleAdvancedOptions").addEventListener("click", () => {
    toggleSection("advancedOptionsContainer", "toggleAdvancedOptions")
  })

  document.getElementById("toggleAlternatives").addEventListener("click", () => {
    toggleSection("routeAlternativesContainer", "toggleAlternatives")
  })

  document.getElementById("toggleNavigationSteps").addEventListener("click", () => {
    toggleSection("navigationStepsContainer", "toggleNavigationSteps")
  })

  // Street View close button
  document.querySelector(".streetview-close").addEventListener("click", () => {
    document.getElementById("streetview-container").style.display = "none"
  })

  // Elevation chart close button
  document.querySelector(".elevation-close").addEventListener("click", () => {
    document.getElementById("elevation-chart-container").style.display = "none"
  })

  // Debug mode toggle
  document.getElementById("debugMode").addEventListener("change", (e) => {
    debugMode = e.target.checked
    document.getElementById("debug-panel").style.display = debugMode ? "block" : "none"
    logDebug("Debug mode:", debugMode ? "enabled" : "disabled")
  })

  // Smart Traffic Analysis toggle
  document.getElementById("smartTrafficEnabled").addEventListener("change", (e) => {
    smartTrafficEnabled = e.target.checked
    logDebug("Smart Traffic Analysis:", smartTrafficEnabled ? "enabled" : "disabled")
  })

  // Show Street View toggle
  document.getElementById("showStreetView").addEventListener("change", (e) => {
    if (e.target.checked && currentRoute) {
      showStreetView(currentRoute.routes[0].legs[0].start_location)
    } else {
      document.getElementById("streetview-container").style.display = "none"
    }
  })

  // Show Elevation toggle
  document.getElementById("showElevation").addEventListener("change", (e) => {
    if (e.target.checked && currentRoute) {
      showElevationChart(currentRoute)
    } else {
      document.getElementById("elevation-chart-container").style.display = "none"
    }
  })

  // --- PHASE 1: SIMULATION CONTROLS ---
  document.getElementById("navigation-stop").addEventListener("click", () => stopNavigation(false)) // false = user clicked stop
  document.getElementById("navigation-pause").addEventListener("click", pauseNavigation)
  document.getElementById("navigation-resume").addEventListener("click", resumeNavigation)

  // Smart Traffic Panel close button
  document.getElementById("close-smart-panel").addEventListener("click", () => {
    document.getElementById("smart-traffic-panel").style.display = "none"
  })

  // Tech-map Bot button
  const techMapBotButton = document.getElementById("techMapBotButton")
  if (techMapBotButton) {
    techMapBotButton.addEventListener("click", () => {
      window.location.href = "/StandaloneChatbot/Chatbot.html"
    })
  }

  // --- PHASE 2: LIVE NAVIGATION CONTROLS ---
  // This is wired up in the DOMContentLoaded listener at the bottom
}

// Function to toggle section visibility
function toggleSection(containerId, toggleBtnId) {
  const container = document.getElementById(containerId)
  const toggleBtn = document.getElementById(toggleBtnId)

  if (!container || !toggleBtn) return

  const icon = toggleBtn.querySelector("i")

  container.classList.toggle("hidden")

  if (container.classList.contains("hidden")) {
    if (icon) {
      icon.setAttribute("data-lucide", "chevron-down")
    }
  } else {
    if (icon) {
      icon.setAttribute("data-lucide", "chevron-up")
    }
  }

  // Re-initialize Lucide icons
  if (typeof lucide !== "undefined" && lucide.createIcons) {
    lucide.createIcons()
  }
}

// Toggle map layers
function toggleLayer(layer, active) {
  logDebug("Toggling layer:", layer, active)
  switch (layer) {
    case "traffic":
      if (active) {
        trafficLayer.setMap(map)
      } else {
        trafficLayer.setMap(null)
      }
      break
    case "terrain":
      if (active) {
        map.setMapTypeId("terrain")
      } else {
        map.setMapTypeId("roadmap")
      }
      break
  }
}

// Show loading indicator
function showLoading() {
  document.getElementById("loading").style.display = "block"
}

// Hide loading indicator
function hideLoading() {
  document.getElementById("loading").style.display = "none"
}

// Debug logging
function logDebug(...args) {
  if (debugMode) {
    console.log(...args)
    const debugPanel = document.getElementById("debug-panel")
    const message = args.map((arg) => (typeof arg === "object" ? JSON.stringify(arg) : arg)).join(" ")
    const timestamp = new Date().toLocaleTimeString()
    debugPanel.innerHTML += `<div>[${timestamp}] ${message}</div>`
    debugPanel.scrollTop = debugPanel.scrollHeight
  }
}

// Smart Traffic Analysis Functions
async function triggerSmartTrafficAnalysis(routeData) {
  if (!smartTrafficEnabled) {
    logDebug("Smart Traffic Analysis is disabled")
    return
  }

  logDebug("Triggering Smart Traffic Analysis with RAG + LLM")

  // Show the RAG screen with loading
  const ragContent = document.getElementById("rag-content")

  ragContent.innerHTML = `
        <div style="text-align: center; padding: 60px 20px;">
            <div class="spinner" style="width: 50px; height: 50px; border: 4px solid #333333; border-top: 4px solid #ffffff; border-radius: 50%; animation: spin 1s linear infinite; margin: 0 auto 20px;"></div>
            <div style="font-size: 15px; font-weight: 600; color: #ffffff;">AI is analyzing traffic conditions...</div>
            <div style="opacity: 0.6; font-size: 13px; margin-top: 8px; color: #ffffff;">RAG retrieval + LLM processing</div>
        </div>
    `

  try {
    // Get the selected route
    const activeRouteElement = document.querySelector(".route-alternative.active")
    const routeIndex = activeRouteElement ? Number.parseInt(activeRouteElement.dataset.index) : 0
    const selectedRoute = routeData.routes[routeIndex]

    // Prepare data for the smart traffic analysis
    const analysisData = {
      route: selectedRoute,
      currentLocation: currentPosition,
      destination: selectedRoute.legs[0].end_location,
      travelMode: "DRIVING",
      routeData: routeData,
    }

    // Call the smart traffic analysis API
    const response = await fetch("/api/smart-traffic-analysis", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(analysisData),
    })

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`)
    }

    const smartTrafficResult = await response.json()
    logDebug("Smart Traffic Analysis Result:", smartTrafficResult)

    // Store the result for later use
    smartTrafficData = smartTrafficResult

    // Display the smart traffic analysis results
    displaySmartTrafficResults(smartTrafficResult)
  } catch (error) {
    console.error("Error in Smart Traffic Analysis:", error)
    logDebug("Smart Traffic Analysis Error:", error)

    // Show error message in RAG screen
    ragContent.innerHTML = `
            <div class="rag-section">
                <div class="rag-section-title">
                    <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/><path d="M12 9v4"/><path d="M12 17h.01"/></svg>
                    Analysis Error
                </div>
                <div class="rag-section-content">
                    Unable to complete smart traffic analysis. Please try again later.
                    <br><br>
                    <small style="opacity: 0.7; color: #ffffff;">Error: ${error.message}</small>
                </div>
            </div>
        `
  }
}

function displaySmartTrafficResults(results) {
  const ragContent = document.getElementById("rag-content")

  let contentHTML = ""

  // Congestion Analysis
  if (results.insights.congestionAnalysis) {
    const congestion = results.insights.congestionAnalysis
    let badgeClass = "rag-badge-success"

    if (congestion.severity === "high") {
      badgeClass = "rag-badge-danger"
    } else if (congestion.severity === "moderate") {
      badgeClass = "rag-badge-warning"
    }

    contentHTML += `
            <div class="rag-section">
                <div class="rag-section-title">
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3v3a2 2 0 0 1-2 2H3"/><path d="M21 8h-3a2 2 0 0 1-2-2V3"/><path d="M3 16h3a2 2 0 0 1 2 2v3"/><path d="M16 21v-3a2 2 0 0 1 2-2h3"/></svg>
                    Live Traffic Conditions
                </div>
                <div class="rag-section-content">
                    <span class="rag-badge ${badgeClass}">${congestion.severity.toUpperCase()}</span>
                    <br><br>
                    ${congestion.message}
                    <br><br>
                    ${congestion.averageSpeed ? `<div class="rag-metric"><span class="rag-metric-label">Current Average Speed</span><span class="rag-metric-value">${congestion.averageSpeed}</span></div>` : ""}
                    ${congestion.liveTrafficDelay !== undefined ? `<div class="rag-metric"><span class="rag-metric-label">Live Traffic Delay</span><span class="rag-metric-value">${congestion.liveTrafficDelay} min</span></div>` : ""}
                    <br>
                    <strong style="color: #ffffff;">Recommended Action:</strong><br>
                    ${congestion.recommendedAction}
                </div>
            </div>
        `
  }

  // Alternative Routes
  if (results.insights.alternativeRoutes && results.insights.alternativeRoutes.length > 0) {
    contentHTML += `
            <div class="rag-section">
                <div class="rag-section-title">
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20"/></svg>
                    Alternative Route Suggestions
                </div>
                <div class="rag-section-content">
        `

    results.insights.alternativeRoutes.forEach((alt) => {
      contentHTML += `
                <div style="background: #000000; border: 1px solid #333333; border-radius: 8px; padding: 12px; margin-bottom: 10px;">
                    <div style="font-weight: 600; margin-bottom: 6px; color: #ffffff;">${alt.description}</div>
                    <div style="font-size: 12px; opacity: 0.8; margin-bottom: 8px; color: #ffffff;">
                        Time: ${alt.timeDifference} | Carbon: ${alt.carbonImpact}
                    </div>
                    ${alt.benefits
                      .map(
                        (benefit) => `
                        <div style="font-size: 12px; opacity: 0.7; padding: 2px 0; color: #ffffff;">
                            <span style="color: #ffffff; font-weight: bold;">✓</span> ${benefit}
                        </div>
                    `,
                      )
                      .join("")}
                </div>
            `
    })

    contentHTML += `
                </div>
            </div>
        `
  }

  // Overall Recommendation - Show at top if available
  if (results.insights.overallRecommendation) {
    const overall = results.insights.overallRecommendation
    contentHTML += `
            <div class="rag-section">
                <div class="rag-section-title">
                    <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a10 10 0 1 0 10 10 4 4 0 0 1-5-5 4 4 0 0 1-5-5"/><path d="M8.5 8.5v.01"/><path d="M16 15.5v.01"/><path d="M12 12v.01"/><path d="M11 17v.01"/><path d="M7 14v.01"/></svg>
                    AI Recommendation
                </div>
                <div class="rag-section-content" style="font-weight: 600; text-align: center; color: #ffffff;">
                    ${overall.message}
                    <br><br>
                    <span style="opacity: 0.8; font-weight: 400; color: #ffffff;">Expected delay: ${overall.estimatedDelay}</span>
                </div>
            </div>
        `
  }

  // Timestamp
  contentHTML += `
        <div style="text-align: center; padding: 16px; border-top: 1px solid #333333; margin-top: 20px; font-size: 12px; opacity: 0.5; color: #ffffff;">
            Analysis completed at ${new Date(results.timestamp).toLocaleTimeString()}
        </div>
    `

  ragContent.innerHTML = contentHTML
}

// Function to start live RAG data updates during navigation
function startRagDataUpdates(data) {
  // Clear any existing interval
  if (ragUpdateInterval) {
    clearInterval(ragUpdateInterval)
  }

  logDebug("Starting SIMULATED RAG data updates...")

  // Update RAG screen every 10 seconds with REAL live metrics
  ragUpdateInterval = setInterval(async () => {
    if (!navigationActive) {
      clearInterval(ragUpdateInterval)
      return
    }

    // Calculate live navigation metrics
    const progress = (navigationPathIndex / navigationPath.length) * 100
    const activeRouteElement = document.querySelector(".route-alternative.active")
    const routeIndex = activeRouteElement ? Number.parseInt(activeRouteElement.dataset.index) : 0
    const route = data.routes[routeIndex]
    const leg = route.legs[0]

    // Calculate remaining distance based on actual position
    const totalDistance = leg.distance.value // meters
    const remainingDistance = totalDistance * (1 - navigationPathIndex / navigationPath.length)

    // Estimate current speed based on progress
    const elapsedTime = (Date.now() - navigationStartTime) / 1000 // seconds
    const distanceTraveled = totalDistance - remainingDistance
    // Avoid division by zero, default to 0
    const currentSpeed = elapsedTime > 0 ? Math.round((distanceTraveled / elapsedTime) * 3.6) : 0 // km/h

    // Calculate ETA based on remaining distance and duration_in_traffic
    const durationInTraffic = leg.duration_in_traffic ? leg.duration_in_traffic.value : leg.duration.value
    const remainingDurationRatio = 1 - progress / 100
    const eta = Math.ceil((durationInTraffic * remainingDurationRatio) / 60)

    // Update RAG screen with live metrics at the top
    updateRagMetrics(
      progress,
      currentSpeed,
      remainingDistance / 1000, // to km
      eta,
      new Date().toLocaleTimeString(),
    )
  }, 1000) // Update every 1 second (was 15000)
}

// This function updates the RAG metric box. It can be called by the sim or live GPS.
function updateRagMetrics(progress, currentSpeed, remainingDistance, eta, timestamp) {
  const ragContent = document.getElementById("rag-content")
  if (!ragContent) return

  // Update or create live metrics section
  const liveMetricsSection = document.getElementById("live-metrics-section")

  if (!liveMetricsSection) {
    const metricsHTML = `
      <div id="live-metrics-section" class="rag-section" style="position: sticky; top: 80px; z-index: 100;">
        <div class="rag-section-title">
          <svg xmlns="http://www.w3.org/2000/svg" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
          Live Navigation
        </div>
        <div class="rag-section-content">
          <div class="rag-metric">
            <span class="rag-metric-label">Progress</span>
            <span class="rag-metric-value" id="live-progress">${progress.toFixed(1)}%</span>
          </div>
          <div class="rag-metric">
            <span class="rag-metric-label">Current Speed</span>
            <span class="rag-metric-value" id="live-speed">${currentSpeed} km/h</span>
          </div>
          <div class="rag-metric">
            <span class="rag-metric-label">Remaining Distance</span>
            <span class="rag-metric-value" id="live-distance">${remainingDistance.toFixed(1)} km</span>
          </div>
          <div class="rag-metric">
            <span class="rag-metric-label">ETA</span>
            <span class="rag-metric-value" id="live-eta">${eta} min</span>
          </div>
          <div class="rag-metric">
            <span class="rag-metric-label">Last Updated</span>
            <span class="rag-metric-value" id="live-timestamp">${timestamp}</span>
          </div>
        </div>
      </div>
    `
    // Insert after the header
    const ragHeader = document.querySelector(".rag-header")
    if (ragHeader) {
      ragHeader.insertAdjacentHTML("afterend", metricsHTML)
    } else {
      ragContent.insertAdjacentHTML("afterbegin", metricsHTML)
    }
  } else {
    // Update existing metrics
    const progressEl = document.getElementById("live-progress")
    const speedEl = document.getElementById("live-speed")
    const distanceEl = document.getElementById("live-distance")
    const etaEl = document.getElementById("live-eta")
    const timestampEl = document.getElementById("live-timestamp")

    if (progressEl) progressEl.textContent = `${progress.toFixed(1)}%`
    if (speedEl) speedEl.textContent = `${currentSpeed} km/h`
    if (distanceEl) distanceEl.textContent = `${remainingDistance.toFixed(1)} km`
    if (etaEl) etaEl.textContent = `${eta} min`
    if (timestampEl) timestampEl.textContent = timestamp
  }
}

// Initialize Lucide icons
if (typeof lucide !== "undefined" && lucide.createIcons) {
  lucide.createIcons()
}

// Elements
const startInput = document.getElementById("startLocation")
const destInput = document.getElementById("destination")
const clearStartBtn = document.getElementById("clearStart")
const clearDestBtn = document.getElementById("clearDestination")
const startButtons = document.getElementById("startButtons")
const destMapButton = document.getElementById("destMapButton")
const searchButton = document.getElementById("searchButton")
const errorContainer = document.getElementById("routeErrorContainer")

// State management
const state = {
  activeInput: null,
  startValue: "",
  destValue: "",
  selectedTravelMode: "DRIVING",
  avoidTolls: false,
  avoidHighways: false,
}

// Clear button handlers
clearStartBtn.addEventListener("click", (e) => {
  e.stopPropagation()
  state.startValue = ""
  startInput.value = ""
  clearStartBtn.classList.add("hidden")
  updateUI()
})

clearDestBtn.addEventListener("click", (e) => {
  e.stopPropagation()
  state.destValue = ""
  destInput.value = ""
  clearDestBtn.classList.add("hidden")
  updateUI()
})

// Input handlers
startInput.addEventListener("input", (e) => {
  state.startValue = e.target.value
  clearStartBtn.classList.toggle("hidden", !state.startValue)
  updateUI()
})

destInput.addEventListener("input", (e) => {
  state.destValue = e.target.value
  clearDestBtn.classList.toggle("hidden", !state.destValue)
  updateUI()
})

// Focus handlers
startInput.addEventListener("focus", (e) => {
  e.stopPropagation()
  state.activeInput = "start"
  updateUI()
})

destInput.addEventListener("focus", (e) => {
  e.stopPropagation()
  state.activeInput = "destination"
  // Show search button when destination is clicked
  if (routesFetched) {
    searchButton.classList.add("visible")
  }
  updateUI()
})

// Click handlers
startInput.addEventListener("click", (e) => {
  e.stopPropagation()
  state.activeInput = "start"
  updateUI()
})

destInput.addEventListener("click", (e) => {
  e.stopPropagation()
  state.activeInput = "destination"
  // Show search button when destination is clicked
  if (routesFetched) {
    searchButton.classList.add("visible")
  }
  updateUI()
})

// Click outside handler
document.addEventListener("click", (e) => {
  const isInputClick = e.target.closest("input, button")
  if (!isInputClick) {
    state.activeInput = null
    updateUI()
  }
})

// Update UI based on state
function updateUI() {
  // Start location buttons
  startButtons.classList.toggle("visible", state.activeInput === "start")

  // Destination map button
  destMapButton.classList.toggle("visible", state.activeInput === "destination" && !state.destValue)

  // Search route button - only show if not already fetched routes or if destination is clicked
  if (!routesFetched) {
    searchButton.classList.toggle("visible", state.destValue)
  }
}

// Function to create autocomplete for input fields
function setupAutocomplete() {
  logDebug("Setting up autocomplete")

  // Get the input elements
  const startInput = document.getElementById("startLocation")
  const destInput = document.getElementById("destination")

  // Create containers for the dropdown results
  const startResultsContainer = document.createElement("div")
  startResultsContainer.className =
    "absolute z-20 w-full bg-black/80 backdrop-blur-sm rounded-xl mt-1 max-h-60 overflow-y-auto hidden"
  startResultsContainer.id = "startResults"
  startInput.parentNode.appendChild(startResultsContainer)

  const destResultsContainer = document.createElement("div")
  destResultsContainer.className =
    "absolute z-20 w-full bg-black/80 backdrop-blur-sm rounded-xl mt-1 max-h-60 overflow-y-auto hidden"
  destResultsContainer.id = "destResults"
  destInput.parentNode.appendChild(destResultsContainer)

  // Setup event listeners for start location input
  let startTimeout
  startInput.addEventListener("input", function () {
    clearTimeout(startTimeout)
    if (this.value.length > 2) {
      startTimeout = setTimeout(() => {
        fetchPlacePredictions(this.value, startResultsContainer, startInput)
      }, 300)
    } else {
      startResultsContainer.innerHTML = ""
      startResultsContainer.classList.add("hidden")
    }
  })

  // Setup event listeners for destination input
  let destTimeout
  destInput.addEventListener("input", function () {
    clearTimeout(destTimeout)
    if (this.value.length > 2) {
      destTimeout = setTimeout(() => {
        fetchPlacePredictions(this.value, destResultsContainer, destInput)
      }, 300)
    } else {
      destResultsContainer.innerHTML = ""
      destResultsContainer.classList.add("hidden")
    }
  })

  // Close dropdowns when clicking outside
  document.addEventListener("click", (e) => {
    if (!e.target.closest("#startLocation") && !e.target.closest("#startResults")) {
      startResultsContainer.classList.add("hidden")
    }
    if (!e.target.closest("#destination") && !e.target.closest("#destResults")) {
      destResultsContainer.classList.add("hidden")
    }
  })

  // Setup Current Location button
  const currentLocationBtn = document.querySelector("#startButtons button:first-child")
  currentLocationBtn.addEventListener("click", () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          // Get address from coordinates using reverse geocoding
          reverseGeocode(position.coords.latitude, position.coords.longitude, startInput)
        },
        () => {
          alert("Unable to retrieve your location")
        },
      )
    } else {
      alert("Geolocation is not supported by your browser")
    }
  })

  // Setup Select on Map buttons
  const selectOnMapBtns = document.querySelectorAll('button:has(i[data-lucide="map"])')
  selectOnMapBtns.forEach((btn) => {
    btn.addEventListener("click", function () {
      // Determine which input we're selecting for
      const isStart = this.closest("#startButtons") !== null
      const targetInput = isStart ? startInput : destInput

      // Enable map click mode
      enableMapSelection(targetInput)
    })
  })

  // Setup Search Route button
  const searchRouteBtn = document.querySelector("#searchButton button")
  searchRouteBtn.addEventListener("click", () => {
    if (startInput.value && destInput.value) {
      // Calculate the route directly from sidebar inputs
      calculateRouteFromSidebar(startInput.value, destInput.value)
    }
  })

  // Setup avoid options
  document.getElementById("avoidTolls").addEventListener("change", (e) => {
    state.avoidTolls = e.target.checked
    if (startInput.value && destInput.value) {
      calculateRouteFromSidebar(startInput.value, destInput.value)
    }
  })

  document.getElementById("avoidHighways").addEventListener("change", (e) => {
    state.avoidHighways = e.target.checked
    if (startInput.value && destInput.value) {
      calculateRouteFromSidebar(startInput.value, destInput.value)
    }
  })
}

// Function to fetch place predictions from the server
function fetchPlacePredictions(query, resultsContainer, inputElement) {
  logDebug("Fetching place predictions for:", query)

  if (!currentPosition) {
    // If currentPosition is not available yet, use a default
    currentPosition = { lat: 40.7128, lng: -74.006 } // New York
  }

  // Make API request to our server endpoint
  fetch(`/api/places?query=${encodeURIComponent(query)}&location=${currentPosition.lat},${currentPosition.lng}`)
    .then((response) => response.json())
    .then((data) => {
      logDebug("Place predictions received:", data)
      resultsContainer.innerHTML = ""

      if (data.status === "OK" && data.results.length > 0) {
        data.results.forEach((place) => {
          const resultItem = document.createElement("div")
          resultItem.className = "p-3 hover:bg-gray-800 cursor-pointer"
          resultItem.innerHTML = `
                        <div class="font-medium text-white">${place.name}</div>
                        <div class="text-sm text-gray-400">${place.formatted_address}</div>
                    `

          resultItem.addEventListener("click", () => {
            inputElement.value = place.formatted_address
            resultsContainer.classList.add("hidden")

            // Update the state for UI updates
            if (inputElement.id === "startLocation") {
              state.startValue = place.formatted_address
              clearStartBtn.classList.remove("hidden")
            } else {
              state.destValue = place.formatted_address
              clearDestBtn.classList.remove("hidden")
            }

            // Update UI
            updateUI()
          })

          resultsContainer.appendChild(resultItem)
        })

        resultsContainer.classList.remove("hidden")
      } else {
        resultsContainer.classList.add("hidden")
      }
    })
    .catch((error) => {
      console.error("Error fetching place predictions:", error)
      logDebug("Error fetching place predictions:", error)
    })
}

// Function to reverse geocode coordinates to address
function reverseGeocode(lat, lng, inputElement) {
  logDebug("Reverse geocoding coordinates:", lat, lng)

  fetch(`/api/geocode?address=${lat},${lng}`)
    .then((response) => response.json())
    .then((data) => {
      logDebug("Reverse geocoding response:", data)

      if (data.status === "OK" && data.results.length > 0) {
        const address = data.results[0].formatted_address
        inputElement.value = address

        // Update state
        if (inputElement.id === "startLocation") {
          state.startValue = address
          clearStartBtn.classList.remove("hidden")
        } else {
          state.destValue = address
          clearDestBtn.classList.remove("hidden")
        }

        // Update UI
        updateUI()
      }
    })
    .catch((error) => {
      console.error("Error reverse geocoding:", error)
      logDebug("Error reverse geocoding:", error)
    })
}

// Function to calculate route directly from sidebar inputs
function calculateRouteFromSidebar(origin, destination) {
  logDebug("Calculating route from:", origin, "to:", destination)

  // Show loading indicator
  showLoading()

  // Hide any previous error messages
  errorContainer.style.display = "none"

  // Get the selected travel mode - always DRIVING now
  const travelMode = "DRIVING"

  // Get avoid options
  const avoidTolls = state.avoidTolls
  const avoidHighways = state.avoidHighways

  // Make API request to our server endpoint
  fetch("/api/directions", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      origin: origin,
      destination: destination,
      travelMode: travelMode,
      alternatives: true,
      avoidTolls: avoidTolls,
      avoidHighways: avoidHighways,
    }),
  })
    .then((response) => response.json())
    .then((data) => {
      logDebug("Route calculation response:", data)

      if (data.status === "OK") {
        // Store the current route data
        currentRoute = data

        try {
          // Clear any existing routes and polylines
          clearRoutes()

          // Process and display the routes
          processRoutes(data)

          // Display route summary in the sidebar for the first route
          displayRouteSummary(data, 0)

          // Display route alternatives in the sidebar
          displayRouteAlternatives(data)

          // Display navigation steps in the sidebar
          displayNavigationSteps(data)

          // Add Start Navigation button
          addStartNavigationButton(data)

          // Check if elevation chart should be shown
          if (document.getElementById("showElevation").checked) {
            showElevationChart(data)
          }

          // Check if street view should be shown
          if (document.getElementById("showStreetView").checked) {
            showStreetView(data.routes[0].legs[0].start_location)
          }

          // Fit the map to the route bounds
          const bounds = new google.maps.LatLngBounds(
            new google.maps.LatLng(data.routes[0].bounds.southwest.lat, data.routes[0].bounds.southwest.lng),
            new google.maps.LatLng(data.routes[0].bounds.northeast.lat, data.routes[0].bounds.northeast.lng),
          )
          map.fitBounds(bounds)

          // Set routesFetched to true and hide search button
          routesFetched = true
          searchButton.classList.remove("visible")

          // Make the route sections visible but collapsed
          const routeAlternativesSection = document.getElementById("routeAlternativesSection")
          const navigationStepsSection = document.getElementById("navigationStepsSection")

          if (routeAlternativesSection) {
            routeAlternativesSection.style.display = "block"
          }

          if (navigationStepsSection) {
            navigationStepsSection.style.display = "block"
          }

          // Initially hide the content of the sections
          const routeAlternativesContainer = document.getElementById("routeAlternativesContainer")
          const navigationStepsContainer = document.getElementById("navigationStepsContainer")

          if (routeAlternativesContainer) {
            routeAlternativesContainer.classList.add("hidden")
          }

          if (navigationStepsContainer) {
            navigationStepsContainer.classList.add("hidden")
          }

          // Update the toggle icons
          const alternativesIcon = document.querySelector("#toggleAlternatives i")
          const navigationStepsIcon = document.querySelector("#toggleNavigationSteps i")

          if (alternativesIcon) {
            alternativesIcon.setAttribute("data-lucide", "chevron-down")
          }

          if (navigationStepsIcon) {
            navigationStepsIcon.setAttribute("data-lucide", "chevron-down")
          }

          // Re-initialize Lucide icons
          if (typeof lucide !== "undefined" && lucide.createIcons) {
            lucide.createIcons()
          }
        } catch (error) {
          console.error("Error processing directions data:", error)
          logDebug("Error processing directions data:", error)
          showErrorMessage("Error processing directions data: " + error.message)
        }
      } else {
        console.error("Direction API error:", data.status)
        logDebug("Direction API error:", data.status, data)

        // Show appropriate error message
        if (data.status === "ZERO_RESULTS") {
          showErrorMessage("No route found between these locations. Please try different locations.")
        } else {
          showErrorMessage("Could not calculate directions: " + data.status)
        }

        // Clear any existing routes
        clearRoutes()
      }
      hideLoading()
    })
    .catch((error) => {
      console.error("Error calculating route:", error)
      logDebug("Error calculating route:", error)
      hideLoading()
      showErrorMessage("Error calculating route. Please try again.")
    })
}

// Function to show error message
function showErrorMessage(message) {
  errorContainer.textContent = message
  errorContainer.style.display = "block"
}

// Function to clear existing routes
function clearRoutes() {
  // Clear the directions renderer
  if (directionsRenderer) {
    directionsRenderer.setMap(null)
    directionsRenderer.setMap(map)
  }

  // Clear any custom polylines
  currentRoutePolylines.forEach((polyline) => {
    polyline.setMap(null)
  })
  currentRoutePolylines = []
}

// Function to process and display routes
function processRoutes(data) {
  if (!data || !data.routes || data.routes.length === 0) return

  // Create polylines for each route
  data.routes.forEach((route, index) => {
    const path = google.maps.geometry.encoding.decodePath(route.overview_polyline.points)

    const polyline = new google.maps.Polyline({
      path: path,
      strokeColor: index === 0 ? "#1a73e8" : "#999999",
      strokeWeight: index === 0 ? 5 : 3,
      strokeOpacity: index === 0 ? 1.0 : 0.7,
      map: index === 0 ? map : null, // Only show the first route initially
    })

    currentRoutePolylines.push(polyline)
  })

  // Add markers for start and end points
  const startLocation = data.routes[0].legs[0].start_location
  const endLocation = data.routes[0].legs[0].end_location

  new google.maps.Marker({
    position: { lat: startLocation.lat, lng: startLocation.lng },
    map: map,
    title: "Start",
    icon: {
      url: "https://maps.google.com/mapfiles/ms/icons/green-dot.png",
    },
  })

  new google.maps.Marker({
    position: { lat: endLocation.lat, lng: endLocation.lng },
    map: map,
    title: "Destination",
    icon: {
      url: "https://maps.google.com/mapfiles/ms/icons/red-dot.png",
    },
  })
}

// Function to add Start Navigation button
function addStartNavigationButton(data) {
  logDebug("Adding Start Navigation button")

  // Check if there's already a button
  let startNavBtn = document.getElementById("start-navigation-btn")
  if (!startNavBtn) {
    startNavBtn = document.createElement("div")
    startNavBtn.id = "start-navigation-btn"
    startNavBtn.className = "mt-4"

    const routeSummaryContainer = document.getElementById("routeSummaryContainer")
    if (routeSummaryContainer) {
      routeSummaryContainer.appendChild(startNavBtn)
    }
  }

  startNavBtn.innerHTML = `
        <button class="bg-blue-600 text-white py-3 rounded-xl font-medium
                    hover:bg-blue-700 active:bg-blue-800
                    transition-all duration-200 flex items-center justify-center gap-2
                    shadow-lg hover:shadow-xl w-full">
            <i data-lucide="navigation" class="h-5 w-5"></i>
            Start Smart Navigation
        </button>
    `

  // Initialize Lucide icons for the new elements
  if (typeof lucide !== "undefined" && lucide.createIcons) {
    lucide.createIcons()
  }

  // Add event listener
  const button = startNavBtn.querySelector("button")
  if (button) {
    button.addEventListener("click", () => {
      startNavigation(data)
      // Hide the start navigation button when clicked
      startNavBtn.style.display = "none"
    })
  }
}

// --- PHASE 1: START NAVIGATION (SIMULATION) ---
function startNavigation(data) {
  logDebug("PHASE 1: Starting smart navigation SIMULATION")

  if (!data || !data.routes || !data.routes.length === 0) return

  // SHOW RAG SCREEN
  const ragScreen = document.getElementById("rag-screen")
  ragScreen.classList.add("active")

  // TRIGGER SMART TRAFFIC ANALYSIS
  triggerSmartTrafficAnalysis(data)

  // Record analysis complete time for smooth transition
  analysisCompleteTime = Date.now()

  // Get the currently selected route
  const activeRouteElement = document.querySelector(".route-alternative.active")
  const routeIndex = activeRouteElement ? Number.parseInt(activeRouteElement.dataset.index) : 0

  const route = data.routes[routeIndex]
  const leg = route.legs[0]

  // Decode the path
  navigationPath = google.maps.geometry.encoding.decodePath(route.overview_polyline.points)

  // Reset navigation state
  navigationActive = true
  navigationPaused = false
  navigationStepIndex = 0
  navigationPathIndex = 0
  navigationStartTime = Date.now()

  // Create simulation marker if it doesn't exist
  if (!navigationMarker) {
    navigationMarker = new google.maps.Marker({
      map: map,
      icon: {
        path: google.maps.SymbolPath.FORWARD_CLOSED_ARROW,
        scale: 6,
        fillColor: "#1a73e8",
        fillOpacity: 1,
        strokeColor: "#ffffff",
        strokeWeight: 2,
        rotation: 0,
      },
    })
  }
  navigationMarker.setPosition(navigationPath[0])
  navigationMarker.setMap(map) // Ensure it's on the map

  // Show navigation container
  document.getElementById("navigation-container").style.display = "block"
  document.getElementById("navigation-pause").style.display = "inline-block"
  document.getElementById("navigation-resume").style.display = "none"

  // Update navigation UI
  updateNavigationUI(leg.steps[0])

  // Start the simulation after a short delay
  setTimeout(() => {
    startNavigationInterval()
    startRagDataUpdates(data) // Start RAG updates based on sim
  }, navigationStartDelay)

  // Center the map on the starting position
  map.setCenter(navigationPath[0])
  map.setZoom(16)
}

// --- PHASE 2: START LIVE NAVIGATION (GPS) ---
function startLiveNavigationMode(data) {
  logDebug("PHASE 2: Starting Live GPS Navigation Mode")
  liveNavigationActive = true // Use a new variable
  navigationStepIndex = 0 // Reset step index for live

  const activeRouteElement = document.querySelector(".route-alternative.active")
  const routeIndex = activeRouteElement ? Number.parseInt(activeRouteElement.dataset.index) : 0
  const route = data.routes[routeIndex]
  const leg = route.legs[0]

  // Ensure navigationPath is set (it should be, but good to double check)
  navigationPath = google.maps.geometry.encoding.decodePath(route.overview_polyline.points)

  // Show the Traveler Navigation Screen
  showTravelerNavigationScreen(navigationPath[0])

  // Update traveler UI with the first step
  updateTravelerNavigationUI(leg.steps[0])

  // Start watching the user's LIVE GPS position
  startLiveLocationTracking()

  // NEW: Start listening for compass heading
  startCompassListener()

  // Stop sim-based RAG updates
  if (ragUpdateInterval) clearInterval(ragUpdateInterval)
  // Live RAG updates will happen inside handleLiveLocationUpdate
}

// --- LIVE GPS TRACKING (Corrected) ---
function startLiveLocationTracking() {
  logDebug("Starting live location tracking (watchPosition)")

  // Stop existing watch
  if (liveLocationWatchId !== null) {
    navigator.geolocation.clearWatch(liveLocationWatchId)
  }

  if (navigator.geolocation) {
    // Watch position with high accuracy
    liveLocationWatchId = navigator.geolocation.watchPosition(
      handleLiveLocationUpdate, // Success callback
      (error) => {
        logDebug("Geolocation watch error:", error)
      },
      {
        enableHighAccuracy: true,
        maximumAge: 0, // Request fresh data
        timeout: 5000, // 5 second timeout
      },
    )
  }
}

// NEW FUNCTION: Listen for device orientation (compass)
function startCompassListener() {
  logDebug("Starting compass listener (deviceorientation)")
  if (window.DeviceOrientationEvent) {
    // Check for iOS 13+ permission requirement
    // @ts-ignore
    if (typeof DeviceOrientationEvent.requestPermission === "function") {
      // @ts-ignore
      DeviceOrientationEvent.requestPermission()
        .then((permissionState) => {
          if (permissionState === "granted") {
            window.addEventListener("deviceorientation", handleDeviceOrientation)
          } else {
            logDebug("Permission for device orientation not granted")
          }
        })
        .catch((error) => logDebug("Device orientation permission error:", error))
    } else {
      // Standard case for Android or older iOS
      window.addEventListener("deviceorientation", handleDeviceOrientation)
    }
  } else {
    logDebug("DeviceOrientationEvent not supported")
  }
}

// NEW FUNCTION: Handle the compass event
const handleDeviceOrientation = (event) => {
  // NEW: Throttle to every 1 second
  const now = Date.now()
  if (now - lastCompassUpdateTime < 1000) {
    return // Not time to update yet
  }
  lastCompassUpdateTime = now
  logDebug("Updating compass heading...") // Log when we actually update

  let alpha = event.alpha
  // @ts-ignore
  if (event.webkitCompassHeading) {
    // Safari (iOS)
    // @ts-ignore
    alpha = event.webkitCompassHeading
  }

  if (alpha !== null) {
    // We have a compass heading
    deviceCompassHeading = alpha
    // We don't log here to avoid flooding the console,
    // logging will happen in handleLiveLocationUpdate
  }
}

// NEW FUNCTION: Stop the compass listener
function stopCompassListener() {
  logDebug("Stopping compass listener")
  window.removeEventListener("deviceorientation", handleDeviceOrientation)
  lastCompassUpdateTime = 0 // Reset throttle
}

// This is the MASTER function for LIVE GPS updates
const handleLiveLocationUpdate = (position) => {
  if (!liveNavigationActive) return // Stop if live navigation isn't active

  // 1. Get REAL user position and speed
  currentPosition = {
    lat: position.coords.latitude,
    lng: position.coords.longitude,
    speed: position.coords.speed, // Speed in m/s
    heading: position.coords.heading, // Direction of travel
  }
  const currentLatLng = new google.maps.LatLng(currentPosition.lat, currentPosition.lng)

  logDebug("Live location updated:", currentPosition)

  // 2. Update Traveler Map Marker
  if (travelerMap && travelerMarker) {
    // Update marker position
    travelerMarker.setPosition(currentLatLng)

    // === START OF UPDATED ROTATION LOGIC ===
    // Update marker rotation (heading)
    const markerIcon = travelerMarker.getIcon()

    // ALWAYS use the live compass heading for rotation
    // position.coords.heading is for direction of *travel*, which is null when stationary.
    // deviceCompassHeading is from the device's compass.
    if (deviceCompassHeading !== null && deviceCompassHeading !== 0) {
      markerIcon.rotation = deviceCompassHeading
      logDebug("Setting marker rotation to compass heading:", deviceCompassHeading)
    } else if (currentPosition.heading !== null && currentPosition.heading > 0) {
      // Fallback to direction of travel if compass is unavailable
      markerIcon.rotation = currentPosition.heading
      logDebug("Setting marker rotation to travel heading:", currentPosition.heading)
    } else {
      // Fallback to path direction if nothing else is available
      const closestIndex = findClosestPointOnRoute(currentPosition)
      if (closestIndex < navigationPath.length - 1) {
        const nextPos = navigationPath[closestIndex + 1]
        markerIcon.rotation = google.maps.geometry.spherical.computeHeading(currentLatLng, nextPos)
        logDebug("Setting marker rotation to path direction")
      }
    }

    travelerMarker.setIcon(markerIcon)
    // === END OF UPDATED ROTATION LOGIC ===

    // Center traveler map on the user
    travelerMap.setCenter(currentLatLng)
  }

  // 3. Update RAG with LIVE metrics
  const activeRouteElement = document.querySelector(".route-alternative.active")
  const routeIndex = activeRouteElement ? Number.parseInt(activeRouteElement.dataset.index) : 0
  const route = currentRoute.routes[routeIndex]
  const leg = route.legs[0]

  const totalDistance = leg.distance.value
  const destination = leg.end_location
  const destLatLng = new google.maps.LatLng(destination.lat, destination.lng)

  const remainingDistance = google.maps.geometry.spherical.computeDistanceBetween(currentLatLng, destLatLng)
  const progress = Math.max(0, Math.min(100, ((totalDistance - remainingDistance) / totalDistance) * 100))
  const currentSpeed = currentPosition.speed ? Math.round(currentPosition.speed * 3.6) : 0 // m/s to km/h

  const durationInTraffic = leg.duration_in_traffic ? leg.duration_in_traffic.value : leg.duration.value
  const remainingDurationRatio = 1 - progress / 100
  const eta = Math.ceil((durationInTraffic * remainingDurationRatio) / 60)

  // Call the RAG UI updater
  updateRagMetrics(
    progress,
    currentSpeed,
    remainingDistance / 1000, // to km
    eta,
    new Date().toLocaleTimeString(),
  )

  // 4. Check for Arrival
  // If within 50 meters of destination, end navigation
  if (remainingDistance < 50) {
    logDebug("User reached destination!")
    stopLiveNavigation() // Stop the LIVE navigation
    // Show completion message
    const ragContent = document.getElementById("rag-content")
    const liveMetrics = document.getElementById("live-metrics-section")
    if (liveMetrics) liveMetrics.style.display = "none" // Hide live metrics

    ragContent.insertAdjacentHTML(
      "afterbegin",
      `
        <div class="rag-section" style="background: rgba(46, 213, 115, 0.2); border-left-color: #2ed573; text-align: center;">
          <div class="rag-section-title" style="justify-content: center;">
            <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V11a10 10 0 1 1-5.93-9.14"/><polyline points="22 4 12 14.01 9 11.01"/></svg>
            Journey Complete!
          </div>
          <div class="rag-section-content" style="font-size: 16px; font-weight: 600; margin: 16px 0;">
            You've safely reached your destination 🎉
          </div>
        </div>
      `,
    )
    return // Stop further processing
  }

  // 5. Update Navigation Instruction Card
  // Find the closest point on the *entire route path*
  const closestPathIndex = findClosestPointOnRoute(currentPosition)
  navigationPathIndex = closestPathIndex // Update global index

  // Find which *step* this path index belongs to
  let totalPathPoints = 0
  for (let i = 0; i < leg.steps.length; i++) {
    const stepPath = google.maps.geometry.encoding.decodePath(leg.steps[i].polyline.points)
    if (closestPathIndex <= totalPathPoints + stepPath.length) {
      // This is the current step
      if (navigationStepIndex !== i) {
        // We have advanced to a new step
        logDebug(`Advanced to navigation step ${i}: ${leg.steps[i].html_instructions}`)
        navigationStepIndex = i
        updateTravelerNavigationUI(leg.steps[i])
      }
      break // Found the step, stop looping
    }
    totalPathPoints += stepPath.length
  }

  // 6. Update Live Metrics (Progress Bar)
  const progressFillElement = document.getElementById("traveler-progress-fill")
  if (progressFillElement) {
    progressFillElement.style.height = `${progress}%`
  }

  // 7. NEW: Get Live Speed Limit
  // Throttle this check to avoid spamming the API
  const now = Date.now()
  if (now - lastSpeedLimitCheckTime > 10000) { // Check every 10 seconds
    lastSpeedLimitCheckTime = now
    getLiveSpeedLimit(currentPosition)
  }
}

// Helper function to find closest point on route
function findClosestPointOnRoute(location) {
  if (!navigationPath || navigationPath.length === 0) return 0

  let minDistance = Number.POSITIVE_INFINITY
  let closestIndex = navigationPathIndex

  // Search only within a reasonable range around current position
  const searchRange = Math.min(100, navigationPath.length - navigationPathIndex)
  const startSearch = Math.max(0, navigationPathIndex - searchRange)
  const endSearch = Math.min(navigationPath.length, navigationPathIndex + searchRange)

  const userLatLng = new google.maps.LatLng(location.lat, location.lng)

  for (let i = startSearch; i < endSearch; i++) {
    const distance = google.maps.geometry.spherical.computeDistanceBetween(userLatLng, navigationPath[i])

    if (distance < minDistance) {
      minDistance = distance
      closestIndex = i
    }
  }

  return closestIndex
}

function showTravelerNavigationScreen(startPosition) {
  logDebug("Showing traveler navigation screen")

  const travelerNavScreen = document.getElementById("traveler-nav-screen")
  travelerNavScreen.classList.add("active")

  // Initialize the traveler map
  initializeTravelerMap(startPosition)

  // Create the traveler navigation marker (blue arrow)
  travelerMarker = new google.maps.Marker({
    position: startPosition,
    map: travelerMap,
    icon: {
      path: google.maps.SymbolPath.FORWARD_CLOSED_ARROW,
      scale: 8,
      fillColor: "#4285F4",
      fillOpacity: 1,
      strokeColor: "#ffffff",
      strokeWeight: 3,
      rotation: 0,
    },
    zIndex: 1000,
  })
}

// Function to update SIMULATION UI (top map)
function updateNavigationUI(step) {
  const instructionElement = document.getElementById("navigation-instruction")
  const distanceElement = document.getElementById("navigation-distance")
  const progressBar = document.getElementById("navigation-progress-bar")

  // Clean HTML instructions
  const cleanInstructions = step.html_instructions.replace(/<[^>]*>/g, " ")

  instructionElement.textContent = cleanInstructions
  distanceElement.textContent = `In ${step.distance.text}`

  // Update progress bar
  const progress = (navigationPathIndex / navigationPath.length) * 100
  progressBar.style.width = `${progress}%`
}

// Function to start SIMULATION interval
function startNavigationInterval() {
  if (navigationInterval) {
    clearInterval(navigationInterval)
  }

  navigationInterval = setInterval(() => {
    if (navigationActive && !navigationPaused) {
      moveAlongPath()
    }
  }, 100)
}

// Function to move SIMULATION marker
function moveAlongPath() {
  if (navigationPathIndex < navigationPath.length - 1) {
    navigationPathIndex++

    const currentPos = navigationPath[navigationPathIndex]
    navigationMarker.setPosition(currentPos)

    // Calculate heading for marker rotation
    if (navigationPathIndex > 0) {
      const prevPos = navigationPath[navigationPathIndex - 1]
      const heading = google.maps.geometry.spherical.computeHeading(prevPos, currentPos)

      // Update marker icon rotation
      navigationMarker.setIcon({
        path: google.maps.SymbolPath.FORWARD_CLOSED_ARROW,
        scale: 6,
        fillColor: "#1a73e8",
        fillOpacity: 1,
        strokeColor: "#ffffff",
        strokeWeight: 2,
        rotation: heading,
      })
    }

    // Center map on marker
    map.setCenter(currentPos)

    // Check if we need to update the step
    const route = currentRoute.routes[0]
    const leg = route.legs[0]

    // Find the current step based on position
    for (let i = 0; i < leg.steps.length; i++) {
      const step = leg.steps[i]
      const stepPath = google.maps.geometry.encoding.decodePath(step.polyline.points)

      // Check if current position is within this step
      for (let j = 0; j < stepPath.length; j++) {
        if (google.maps.geometry.spherical.computeDistanceBetween(currentPos, stepPath[j]) < 50) {
          if (navigationStepIndex !== i) {
            navigationStepIndex = i
            updateNavigationUI(step)
            // DO NOT update traveler UI here
          }
          break
        }
      }
    }

    // Update progress bar
    const progress = (navigationPathIndex / navigationPath.length) * 100
    document.getElementById("navigation-progress-bar").style.width = `${progress}%`
  } else {
    // End of route - TRANSITION TO PHASE 2
    logDebug("PHASE 1: Simulation complete. Transitioning to Live Mode.")
    stopNavigation(true) // true = simulation finished, transition to live mode
  }
}

// This function now handles BOTH stopping the sim AND transitioning
function stopNavigation(simulationComplete = false) {
  logDebug("Stopping simulation...")

  navigationActive = false
  if (navigationInterval) {
    clearInterval(navigationInterval)
    navigationInterval = null
  }

  if (navigationMarker) {
    navigationMarker.setMap(null)
    navigationMarker = null
  }

  document.getElementById("navigation-container").style.display = "none"

  // Stop sim-based RAG updates
  if (ragUpdateInterval) {
    clearInterval(ragUpdateInterval)
    ragUpdateInterval = null
  }

  if (simulationComplete) {
    // --- TRANSITION TO PHASE 2 ---
    logDebug("PHASE 1 COMPLETE. Starting PHASE 2: Live GPS")
    startLiveNavigationMode(currentRoute)
  } else {
    // User manually clicked "Stop"
    logDebug("Simulation stopped by user.")
    // Show the "Start Navigation" button again
    const startNavBtn = document.getElementById("start-navigation-btn")
    if (startNavBtn) {
      startNavBtn.style.display = "block"
    }
    // Also hide the smart traffic panel
    document.getElementById("rag-screen").classList.remove("active")
  }
}

// --- STOP FUNCTION FOR LIVE NAVIGATION (PHASE 2) ---
function stopLiveNavigation() {
  logDebug("Stopping LIVE GPS navigation")

  liveNavigationActive = false

  // Stop watching GPS
  if (liveLocationWatchId !== null) {
    navigator.geolocation.clearWatch(liveLocationWatchId)
    liveLocationWatchId = null
  }

  // NEW: Stop listening for compass heading
  stopCompassListener()

  // Stop updating RAG
  if (ragUpdateInterval) {
    clearInterval(ragUpdateInterval)
    ragUpdateInterval = null
  }

  // Clean up traveler map markers
  if (travelerMarker) {
    travelerMarker.setMap(null)
    travelerMarker = null
  }

  if (travelerPolyline) {
    travelerPolyline.setMap(null)
    travelerPolyline = null
  }

  // Reset travelerMap
  travelerMap = null

  // Hide the traveler navigation screen
  const travelerNavScreen = document.getElementById("traveler-nav-screen")
  travelerNavScreen.classList.remove("active")

  // Per your request, the RAG screen and sidebar are left "untouched"
  // We will just hide the live metrics box from the RAG screen
  const liveMetrics = document.getElementById("live-metrics-section")
  if (liveMetrics) {
    liveMetrics.style.display = "none"
  }

  // Show the "Start Navigation" button again in the sidebar
  const startNavBtn = document.getElementById("start-navigation-btn")
  if (startNavBtn) {
    startNavBtn.style.display = "block"
  }
}

// Function to pause SIMULATION
function pauseNavigation() {
  logDebug("Pausing simulation")

  navigationPaused = true
  document.getElementById("navigation-pause").style.display = "none"
  document.getElementById("navigation-resume").style.display = "inline-block"
}

// Function to resume SIMULATION
function resumeNavigation() {
  logDebug("Resuming simulation")

  navigationPaused = false
  document.getElementById("navigation-resume").style.display = "none"
  document.getElementById("navigation-pause").style.display = "inline-block"
}

// Function to display route summary in the sidebar
function displayRouteSummary(data, routeIndex = 0) {
  logDebug("Displaying route summary for route index:", routeIndex)

  if (!data || !data.routes || !data.routes[routeIndex]) return

  const route = data.routes[routeIndex]
  const leg = route.legs[0]

  const summaryContainer = document.getElementById("routeSummaryContainer")
  summaryContainer.innerHTML = ""

  const summaryElement = document.createElement("div")
  summaryElement.className = "route-summary"
  summaryElement.innerHTML = `
        <div class="route-summary-header text-white">Route Summary</div>
        <div class="route-summary-detail">
            <i data-lucide="clock" class="h-4 w-4 text-gray-400"></i>
            <span class="text-white">${leg.duration.text}</span>
        </div>
        <div class="route-summary-detail">
            <i data-lucide="map" class="h-4 w-4 text-gray-400"></i>
            <span class="text-white">${leg.distance.text}</span>
        </div>
        <div class="route-summary-detail">
            <i data-lucide="navigation" class="h-4 w-4 text-gray-400"></i>
            <span class="text-white">${leg.start_address.split(",")[0]} to ${leg.end_address.split(",")[0]}</span>
        </div>
        <div class="route-summary-detail">
            <i data-lucide="brain" class="h-4 w-4 text-blue-400"></i>
            <span class="text-blue-300">AI-powered insights available</span>
        </div>
    `

  summaryContainer.appendChild(summaryElement)

  // Initialize Lucide icons for the new elements
  if (typeof lucide !== "undefined" && lucide.createIcons) {
    lucide.createIcons()
  }

  // Show the Start Navigation button
  addStartNavigationButton(data)
}

// Function to display route alternatives in the sidebar
// Function to display route alternatives in the sidebar
function displayRouteAlternatives(data) {
  logDebug("Displaying route alternatives")

  if (!data || !data.routes || data.routes.length <= 1) return

  const alternativesContainer = document.getElementById("routeAlternativesContainer")
  if (!alternativesContainer) return

  alternativesContainer.innerHTML = ""

  data.routes.forEach((route, index) => {
    const leg = route.legs[0]
    const alternativeElement = document.createElement("div")
    alternativeElement.className = `route-alternative ${index === 0 ? "active" : ""}`
    alternativeElement.dataset.index = index

    alternativeElement.innerHTML = `
            <div class="flex items-center">
                <i data-lucide="route" class="h-5 w-5 text-white mr-2"></i>
                <div>
                    <div class="text-white font-medium">${leg.duration.text} (${leg.distance.text})</div>
                    <div class="text-gray-400 text-xs">${index === 0 ? "AI-Optimized Route" : "Alternative route"}</div>
                </div>
            </div>
        `

    alternativeElement.addEventListener("click", () => {
      // Update active state
      document.querySelectorAll(".route-alternative").forEach((el) => {
        el.classList.remove("active")
      })
      alternativeElement.classList.add("active")

      // Update the visible route on the map
      currentRoutePolylines.forEach((polyline, polyIndex) => {
        polyline.setMap(polyIndex === index ? map : null)
        polyline.setOptions({
          strokeColor: polyIndex === index ? "#1a73e8" : "#999999",
          strokeWeight: polyIndex === index ? 5 : 3,
          strokeOpacity: polyIndex === index ? 1.0 : 0.7,
        })
      })

      // Update route summary with the selected route
      displayRouteSummary(data, index)

      // Update navigation steps with the selected route
      displayNavigationSteps(data, index)

      // Update street view if enabled
      if (document.getElementById("showStreetView").checked) {
        showStreetView(data.routes[index].legs[0].start_location)
      }

      // Show the Start Navigation button
      const startNavBtn = document.getElementById("start-navigation-btn")
      if (startNavBtn) {
        startNavBtn.style.display = "block"
      } else {
        // If button doesn't exist, create it
        addStartNavigationButton(data)
      }
    })

    alternativesContainer.appendChild(alternativeElement)
  })

  // Add CSS for hover and active states to match sidebar colors
  const style = document.createElement("style")
  style.textContent = `
        .route-alternative {
            padding: 10px;
            margin-bottom: 8px;
            border-radius: 8px;
            cursor: pointer;
            transition: all 0.2s ease;
        }
        .route-alternative:hover {
            background-color: rgba(59, 130, 246, 0.2); /* Sidebar hover color */
        }
        .route-alternative.active {
            background-color: rgba(59, 130, 246, 0.3); /* Sidebar active color */
            border-left: 3px solid #3b82f6; /* Sidebar accent color */
        }
    `
  document.head.appendChild(style)

  // Initialize Lucide icons for the new elements
  if (typeof lucide !== "undefined" && lucide.createIcons) {
    lucide.createIcons()
  }
}
// Function to display navigation steps in the sidebar
function displayNavigationSteps(data, routeIndex = 0) {
  logDebug("Displaying navigation steps for route index:", routeIndex)

  if (!data || !data.routes || !data.routes[routeIndex]) return

  const route = data.routes[routeIndex]
  const leg = route.legs[0]

  const stepsContainer = document.getElementById("navigationStepsContainer")
  if (!stepsContainer) return

  // Clear previous steps
  stepsContainer.innerHTML = ""

  const stepsElement = document.createElement("div")
  stepsElement.className = "navigation-steps"

  // Add a header to show which route these steps are for
  const headerElement = document.createElement("div")
  headerElement.className = "navigation-steps-header mb-3 text-white font-medium"
  headerElement.innerHTML = `
        <div class="flex items-center">
            <i data-lucide="map-pin" class="h-4 w-4 mr-2 text-blue-500"></i>
            <span>Directions - Route ${routeIndex + 1} (${leg.duration.text})</span>
        </div>
    `
  stepsElement.appendChild(headerElement)

  leg.steps.forEach((step, index) => {
    const stepElement = document.createElement("div")
    stepElement.className = "step-item"

    // Determine the appropriate icon based on the maneuver
    let iconName = "arrow-right"
    if (step.maneuver) {
      if (step.maneuver.includes("left")) iconName = "arrow-left"
      if (step.maneuver.includes("right")) iconName = "arrow-right"
      if (step.maneuver.includes("uturn")) iconName = "refresh-ccw"
      if (step.maneuver.includes("merge")) iconName = "git-merge"
      if (step.maneuver.includes("fork")) iconName = "git-fork"
      if (step.maneuver.includes("roundabout")) iconName = "rotate-cw"
    }

    // Clean HTML instructions
    const cleanInstructions = step.html_instructions.replace(/<[^>]*>/g, " ")

    stepElement.innerHTML = `
            <div class="step-icon">
                <i data-lucide="${iconName}" class="h-4 w-4 text-white"></i>
            </div>
            <div class="step-content">
                <div class="step-instruction text-white">${cleanInstructions}</div>
                <div class="step-distance text-gray-400">${step.distance.text} · ${step.duration.text}</div>
            </div>
        `

    stepsElement.appendChild(stepElement)
  })

  stepsContainer.appendChild(stepsElement)

  // Initialize Lucide icons for the new elements
  if (typeof lucide !== "undefined" && lucide.createIcons) {
    lucide.createIcons()
  }
}

// Function to enable map selection mode
let mapSelectionMode = false
let targetInputForMap = null
let mapClickListener = null

function enableMapSelection(inputElement) {
  logDebug("Enabling map selection mode for:", inputElement.id)

  // Disable any existing map click listener
  if (mapClickListener) {
    google.maps.event.removeListener(mapClickListener)
  }

  // Set the target input
  targetInputForMap = inputElement
  mapSelectionMode = true

  // Show a message to the user
  alert("Click on the map to select a location")

  // Add a click listener to the map
  mapClickListener = google.maps.event.addListener(map, "click", (event) => {
    const lat = event.latLng.lat()
    const lng = event.latLng.lng()

    logDebug("Map clicked at:", lat, lng)

    // Add a marker at the clicked location
    new google.maps.Marker({
      position: { lat, lng },
      map: map,
      animation: google.maps.Animation.DROP,
    })

    // Reverse geocode the coordinates
    reverseGeocode(lat, lng, targetInputForMap)

    // Disable map selection mode
    mapSelectionMode = false
    google.maps.event.removeListener(mapClickListener)
    mapClickListener = null
  })
}

// Function to show street view
function showStreetView(location) {
  logDebug("Showing street view for location:", location)

  const streetViewContainer = document.getElementById("streetview-container")

  // Check if location is a LatLng object or a simple object with lat/lng properties
  const position = location.lat && location.lng ? location : { lat: location.lat(), lng: location.lng() }

  streetViewService.getPanorama({ location: position, radius: 50 }, (data, status) => {
    if (status === google.maps.StreetViewStatus.OK) {
      streetViewContainer.style.display = "block"
      streetViewPanorama.setPosition(position)
      streetViewPanorama.setPov({
        heading: 0,
        pitch: 0,
      })
    } else {
      alert("Street View is not available at this location")
      streetViewContainer.style.display = "none"
    }
  })
}

// Function to show elevation chart
function showElevationChart(data) {
  logDebug("Showing elevation chart for route")

  if (!data || !data.routes || data.routes.length === 0) return

  const route = data.routes[0]
  const path = google.maps.geometry.encoding.decodePath(route.overview_polyline.points)

  // Sample the path at regular intervals
  const samples = Math.min(path.length, 256) // Maximum 256 samples
  const sampledPath = []

  for (let i = 0; i < samples; i++) {
    const index = Math.floor((i * path.length) / samples)
    sampledPath.push(path[index])
  }

  // Request elevation data
  elevationService.getElevationAlongPath(
    {
      path: sampledPath,
      samples: samples,
    },
    (results, status) => {
      if (status === google.maps.ElevationStatus.OK) {
        const elevationContainer = document.getElementById("elevation-chart-container")
        const elevationChart = document.getElementById("elevation-chart")

        elevationContainer.style.display = "block"

        // Create a simple elevation chart using canvas
        const canvas = document.createElement("canvas")
        canvas.width = elevationChart.clientWidth
        canvas.height = elevationChart.clientHeight
        elevationChart.innerHTML = ""
        elevationChart.appendChild(canvas)

        const ctx = canvas.getContext("2d")
        ctx.clearRect(0, 0, canvas.width, canvas.height)

        // Find min and max elevation
        let minElevation = Number.POSITIVE_INFINITY
        let maxElevation = Number.NEGATIVE_INFINITY

        results.forEach((result) => {
          minElevation = Math.min(minElevation, result.elevation)
          maxElevation = Math.max(maxElevation, result.elevation)
        })

        // Add some padding
        const padding = (maxElevation - minElevation) * 0.1
        minElevation -= padding
        maxElevation += padding

        // Draw the chart
        ctx.beginPath()
        ctx.strokeStyle = "#1a73e8"
        ctx.lineWidth = 2

        results.forEach((result, i) => {
          const x = i * (canvas.width / results.length)
          const y = canvas.height - ((result.elevation - minElevation) / (maxElevation - minElevation)) * canvas.height

          if (i === 0) {
            ctx.moveTo(x, y)
          } else {
            ctx.lineTo(x, y)
          }
        })

        ctx.stroke()

        // Add labels
        ctx.font = "12px Arial"
        ctx.fillStyle = "#333"
        ctx.fillText(`Min: ${Math.round(minElevation)}m`, 10, canvas.height - 5)
        ctx.fillText(`Max: ${Math.round(maxElevation)}m`, canvas.width - 70, 15)
      } else {
        alert("Elevation data is not available for this route")
        document.getElementById("elevation-chart-container").style.display = "none"
      }
    },
  )
}

// Call this function after the map is initialized
function initSidebarFunctionality() {
  setupAutocomplete()

  // Initial UI update
  updateUI()

  // Hide the sections initially
  const routeAlternativesContainer = document.getElementById("routeAlternativesContainer")
  const navigationStepsContainer = document.getElementById("navigationStepsContainer")

  if (routeAlternativesContainer) {
    routeAlternativesContainer.classList.add("hidden")
  }

  if (navigationStepsContainer) {
    navigationStepsContainer.classList.add("hidden")
  }
}

// Initialize Traveler Navigation Map (Bottom Half)
function initializeTravelerMap(startPosition) {
  logDebug("Initializing traveler navigation map")

  if (!travelerMap) {
    travelerMap = new google.maps.Map(document.getElementById("traveler-nav-map"), {
      center: startPosition,
      zoom: 17,
      mapTypeId: google.maps.MapTypeId.ROADMAP,
      zoomControl: false,
      mapTypeControl: false,
      streetViewControl: false,
      fullscreenControl: false,
      disableDefaultUI: true,
      styles: [
        {
          featureType: "all",
          elementType: "labels",
          stylers: [{ visibility: "off" }],
        },
        {
          featureType: "road",
          elementType: "geometry",
          stylers: [{ color: "#4a4a4c" }, { lightness: -20 }],
        },
        {
          featureType: "landscape",
          elementType: "geometry",
          stylers: [{ color: "#2c2c2e" }],
        },
        {
          featureType: "water",
          elementType: "geometry",
          stylers: [{ color: "#1a1a1c" }],
        },
      ],
    })

    // Draw the route on the traveler map
    if (navigationPath && navigationPath.length > 0) {
      travelerPolyline = new google.maps.Polyline({
        path: navigationPath,
        strokeColor: "#4285F4",
        strokeWeight: 6,
        strokeOpacity: 1.0,
        map: travelerMap,
      })
    }

    // Traveler marker is created in showTravelerNavigationScreen
  }
}

// Update Traveler Navigation UI (Bottom map)
function updateTravelerNavigationUI(step) {
  const distanceElement = document.getElementById("traveler-nav-distance")
  const instructionElement = document.getElementById("traveler-nav-instruction")
  // const speedLimitElement = document.getElementById("traveler-speed-limit") // REMOVED

  // Clean HTML instructions
  const cleanInstructions = step.html_instructions.replace(/<[^>]*>/g, " ")

  // Update the instruction card
  if (distanceElement) {
    distanceElement.textContent = step.distance.text
  }

  if (instructionElement) {
    instructionElement.textContent = cleanInstructions
  }

  // Update speed limit (simulated) - REMOVED STATIC LOGIC
  
  // Progress bar is updated in handleLiveLocationUpdate
}

// NEW FUNCTION: Get live speed limit from server
async function getLiveSpeedLimit(location) {
  if (!location) return;

  logDebug("Fetching live speed limit for:", location.lat, location.lng);
  try {
    const response = await fetch(`/api/speed-limit?lat=${location.lat}&lng=${location.lng}`);
    if (!response.ok) {
      throw new Error(`Speed limit API error: ${response.status}`);
    }
    const data = await response.json();
    const speedLimitElement = document.getElementById("traveler-speed-limit");

    if (data.speedLimit) {
      logDebug("Live speed limit received:", data.speedLimit);
      // Directly update the UI
      if (speedLimitElement) {
        speedLimitElement.textContent = data.speedLimit;
      }
    } else {
      logDebug("Speed limit data not found in response.");
      // Show N/A if Google doesn't have data for this road
      if (speedLimitElement) {
        speedLimitElement.textContent = "N/A"; 
      }
    }
  } catch (error) {
    console.error("Error fetching live speed limit:", error.message);
    logDebug("Error fetching live speed limit:", error.message);
    // Optionally hide or show 'N/A'
    const speedLimitElement = document.getElementById("traveler-speed-limit");
    if (speedLimitElement) {
      speedLimitElement.textContent = "N/A"; // Show N/A on error
    }
  }
}


// At the bottom of the file, add the End Trip button event listener
document.addEventListener("DOMContentLoaded", () => {
  const endTripBtn = document.getElementById("end-trip-btn")
  if (endTripBtn) {
    endTripBtn.addEventListener("click", () => {
      logDebug("End Trip button clicked by user")
      stopLiveNavigation() // Call the new, specific stop function
    })
  }
})