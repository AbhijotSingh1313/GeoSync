// GeoSync Application JavaScript
class GeoSync {
    constructor() {
        this.currentLocation = null;
        this.userTimezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
        this.refreshInterval = null;
        this.searchTimeout = null;
        this.selectedSuggestionIndex = -1;
        this.lastRequest = null;
        
        // Weather codes mapping
        this.weatherCodes = {
            0: { description: "Clear sky", icon: "☀️" },
            1: { description: "Mainly clear", icon: "🌤️" },
            2: { description: "Partly cloudy", icon: "⛅" },
            3: { description: "Overcast", icon: "☁️" },
            45: { description: "Fog", icon: "🌫️" },
            48: { description: "Depositing rime fog", icon: "🌫️" },
            51: { description: "Light drizzle", icon: "🌦️" },
            53: { description: "Moderate drizzle", icon: "🌦️" },
            55: { description: "Dense drizzle", icon: "🌦️" },
            61: { description: "Slight rain", icon: "🌧️" },
            63: { description: "Moderate rain", icon: "🌧️" },
            65: { description: "Heavy rain", icon: "🌧️" },
            71: { description: "Slight snow", icon: "🌨️" },
            73: { description: "Moderate snow", icon: "🌨️" },
            75: { description: "Heavy snow", icon: "❄️" },
            80: { description: "Slight rain showers", icon: "🌦️" },
            81: { description: "Moderate rain showers", icon: "🌦️" },
            82: { description: "Violent rain showers", icon: "⛈️" },
            95: { description: "Thunderstorm", icon: "⛈️" },
            96: { description: "Thunderstorm with hail", icon: "⛈️" },
            99: { description: "Thunderstorm with heavy hail", icon: "⛈️" }
        };

        this.init();
    }

    init() {
        this.setupEventListeners();
        this.updateUserTime();
        this.loadTheme();
        this.startTimeUpdates();
        
        // Try to load last searched location
        const lastLocation = this.getLastLocation();
        if (lastLocation) {
            setTimeout(() => {
                this.loadLocationData(lastLocation.lat, lastLocation.lon, lastLocation.name);
            }, 500);
        }
    }

    setupEventListeners() {
        // Theme toggle
        const themeToggle = document.getElementById('themeToggle');
        if (themeToggle) {
            themeToggle.addEventListener('click', () => this.toggleTheme());
        }
        
        // Location search
        const searchInput = document.getElementById('locationSearch');
        if (searchInput) {
            searchInput.addEventListener('input', (e) => this.handleSearchInput(e.target.value));
            searchInput.addEventListener('keydown', (e) => this.handleSearchKeydown(e));
            searchInput.addEventListener('focus', () => {
                if (searchInput.value.length >= 2) {
                    this.handleSearchInput(searchInput.value);
                }
            });
        }
        
        // Detect location button
        const detectBtn = document.getElementById('detectLocationBtn');
        if (detectBtn) {
            detectBtn.addEventListener('click', () => this.detectUserLocation());
        }
        
        // Retry button
        const retryBtn = document.getElementById('retryBtn');
        if (retryBtn) {
            retryBtn.addEventListener('click', () => this.retryLastRequest());
        }
        
        // Click outside to close suggestions
        document.addEventListener('click', (e) => {
            if (!e.target.closest('.search-input-wrapper')) {
                this.hideSuggestions();
            }
        });
    }

    // Theme Management
    toggleTheme() {
        const currentScheme = document.documentElement.getAttribute('data-color-scheme');
        const systemPrefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
        const currentTheme = currentScheme || (systemPrefersDark ? 'dark' : 'light');
        const newTheme = currentTheme === 'dark' ? 'light' : 'dark';
        
        document.documentElement.setAttribute('data-color-scheme', newTheme);
        localStorage.setItem('theme', newTheme);
        
        // Update theme icon
        const themeIcon = document.querySelector('.theme-icon');
        if (themeIcon) {
            themeIcon.textContent = newTheme === 'dark' ? '☀️' : '🌙';
        }
    }

    loadTheme() {
        const savedTheme = localStorage.getItem('theme');
        if (savedTheme) {
            document.documentElement.setAttribute('data-color-scheme', savedTheme);
            const themeIcon = document.querySelector('.theme-icon');
            if (themeIcon) {
                themeIcon.textContent = savedTheme === 'dark' ? '☀️' : '🌙';
            }
        }
    }

    // Time Management
    updateUserTime() {
        const now = new Date();
        const timeString = now.toLocaleTimeString('en-US', {
            hour12: false,
            hour: '2-digit',
            minute: '2-digit'
        });
        const userTimeEl = document.getElementById('userTime');
        if (userTimeEl) {
            userTimeEl.textContent = timeString;
        }
    }

    startTimeUpdates() {
        this.updateUserTime();
        setInterval(() => this.updateUserTime(), 1000);
    }

    calculateTimeDifference(targetTimezone) {
        try {
            const now = new Date();
            const userTime = new Date(now.toLocaleString('en-US', { timeZone: this.userTimezone }));
            const targetTime = new Date(now.toLocaleString('en-US', { timeZone: targetTimezone }));
            
            const diffMs = targetTime.getTime() - userTime.getTime();
            const diffHours = Math.round(diffMs / (1000 * 60 * 60));
            
            if (diffHours === 0) return 'Same time zone';
            const ahead = diffHours > 0 ? 'ahead' : 'behind';
            const hours = Math.abs(diffHours);
            return `${hours}h ${ahead}`;
        } catch (error) {
            console.error('Time calculation error:', error);
            return 'Unknown';
        }
    }

    // Search Functionality
    async handleSearchInput(query) {
        if (this.searchTimeout) {
            clearTimeout(this.searchTimeout);
        }

        if (query.length < 2) {
            this.hideSuggestions();
            return;
        }

        this.showSearchLoading();
        
        this.searchTimeout = setTimeout(async () => {
            try {
                const suggestions = await this.searchLocations(query);
                this.showSuggestions(suggestions);
            } catch (error) {
                console.error('Search error:', error);
                this.hideSuggestions();
            }
            this.hideSearchLoading();
        }, 300);
    }

    handleSearchKeydown(e) {
        const suggestions = document.querySelectorAll('.suggestion-item:not(.no-results)');
        
        if (e.key === 'ArrowDown') {
            e.preventDefault();
            this.selectedSuggestionIndex = Math.min(this.selectedSuggestionIndex + 1, suggestions.length - 1);
            this.updateSelectedSuggestion();
        } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            this.selectedSuggestionIndex = Math.max(this.selectedSuggestionIndex - 1, -1);
            this.updateSelectedSuggestion();
        } else if (e.key === 'Enter') {
            e.preventDefault();
            if (this.selectedSuggestionIndex >= 0 && suggestions[this.selectedSuggestionIndex]) {
                this.selectSuggestion(suggestions[this.selectedSuggestionIndex]);
            } else if (e.target.value.trim()) {
                // Search for first result
                this.searchAndSelectFirst(e.target.value.trim());
            }
        } else if (e.key === 'Escape') {
            this.hideSuggestions();
            e.target.blur();
        }
    }

    async searchAndSelectFirst(query) {
        try {
            this.showSearchLoading();
            const suggestions = await this.searchLocations(query);
            if (suggestions.length > 0) {
                this.selectLocation(suggestions[0]);
            } else {
                this.showError(`No results found for "${query}"`);
            }
        } catch (error) {
            console.error('Search error:', error);
            this.showError('Search failed. Please try again.');
        }
        this.hideSearchLoading();
    }

    updateSelectedSuggestion() {
        const suggestions = document.querySelectorAll('.suggestion-item:not(.no-results)');
        suggestions.forEach((item, index) => {
            item.classList.toggle('selected', index === this.selectedSuggestionIndex);
        });
    }

    async searchLocations(query) {
        const url = `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=5&addressdetails=1`;
        
        try {
            const response = await fetch(url, {
                headers: {
                    'User-Agent': 'GeoSync/1.0'
                }
            });
            
            if (!response.ok) {
                throw new Error(`Search failed: ${response.status}`);
            }
            
            return await response.json();
        } catch (error) {
            console.error('Nominatim API error:', error);
            throw error;
        }
    }

    showSuggestions(suggestions) {
        const container = document.getElementById('searchSuggestions');
        if (!container) return;
        
        if (suggestions.length === 0) {
            container.innerHTML = '<div class="suggestion-item no-results">No results found</div>';
        } else {
            container.innerHTML = suggestions.map(item => {
                const name = item.name || item.display_name.split(',')[0];
                return `
                    <div class="suggestion-item" data-lat="${item.lat}" data-lon="${item.lon}" data-name="${item.display_name}">
                        <div class="suggestion-name">${name}</div>
                        <div class="suggestion-address">${item.display_name}</div>
                    </div>
                `;
            }).join('');
            
            // Add click listeners
            container.querySelectorAll('.suggestion-item:not(.no-results)').forEach(item => {
                item.addEventListener('click', () => this.selectSuggestion(item));
            });
        }
        
        container.classList.add('show');
        this.selectedSuggestionIndex = -1;
    }

    selectSuggestion(item) {
        const lat = parseFloat(item.dataset.lat);
        const lon = parseFloat(item.dataset.lon);
        const name = item.dataset.name;
        
        this.selectLocation({ lat, lon, display_name: name });
    }

    selectLocation(location) {
        const searchInput = document.getElementById('locationSearch');
        if (searchInput) {
            searchInput.value = location.display_name.split(',')[0];
        }
        this.hideSuggestions();
        this.loadLocationData(location.lat, location.lon, location.display_name);
    }

    hideSuggestions() {
        const container = document.getElementById('searchSuggestions');
        if (container) {
            container.classList.remove('show');
        }
        this.selectedSuggestionIndex = -1;
    }

    showSearchLoading() {
        const loading = document.getElementById('searchLoading');
        if (loading) {
            loading.classList.add('show');
        }
    }

    hideSearchLoading() {
        const loading = document.getElementById('searchLoading');
        if (loading) {
            loading.classList.remove('show');
        }
    }

    // Location Detection
    detectUserLocation() {
        if (!navigator.geolocation) {
            this.showError('Geolocation is not supported by this browser');
            return;
        }

        const btn = document.getElementById('detectLocationBtn');
        if (btn) {
            btn.disabled = true;
            btn.textContent = '📍 Detecting...';
        }

        navigator.geolocation.getCurrentPosition(
            async (position) => {
                const { latitude, longitude } = position.coords;
                try {
                    // Get location name from coordinates
                    const response = await fetch(`https://nominatim.openstreetmap.org/reverse?lat=${latitude}&lon=${longitude}&format=json`, {
                        headers: {
                            'User-Agent': 'GeoSync/1.0'
                        }
                    });
                    
                    if (response.ok) {
                        const data = await response.json();
                        const locationName = data.display_name || `${latitude.toFixed(2)}, ${longitude.toFixed(2)}`;
                        
                        this.loadLocationData(latitude, longitude, locationName);
                        const searchInput = document.getElementById('locationSearch');
                        if (searchInput) {
                            searchInput.value = data.name || locationName.split(',')[0];
                        }
                    } else {
                        this.loadLocationData(latitude, longitude, `${latitude.toFixed(2)}, ${longitude.toFixed(2)}`);
                    }
                } catch (error) {
                    console.error('Reverse geocoding error:', error);
                    this.loadLocationData(latitude, longitude, `${latitude.toFixed(2)}, ${longitude.toFixed(2)}`);
                }
                
                if (btn) {
                    btn.disabled = false;
                    btn.textContent = '📍 Detect My Location';
                }
            },
            (error) => {
                let message = 'Unable to detect location';
                switch (error.code) {
                    case error.PERMISSION_DENIED:
                        message = 'Location access denied by user';
                        break;
                    case error.POSITION_UNAVAILABLE:
                        message = 'Location information unavailable';
                        break;
                    case error.TIMEOUT:
                        message = 'Location request timed out';
                        break;
                }
                this.showError(message);
                
                if (btn) {
                    btn.disabled = false;
                    btn.textContent = '📍 Detect My Location';
                }
            },
            {
                timeout: 10000,
                enableHighAccuracy: true
            }
        );
    }

    // Main Data Loading
    async loadLocationData(lat, lon, name) {
        this.currentLocation = { lat, lon, name };
        this.lastRequest = { lat, lon, name };
        this.saveLastLocation(this.currentLocation);
        
        this.showLoading();
        
        try {
            // Load all data in parallel
            const [weatherData, earthquakeData] = await Promise.all([
                this.getWeatherData(lat, lon),
                this.getEarthquakeData(lat, lon)
            ]);

            this.displayLocationData(lat, lon, name, weatherData, earthquakeData);
            this.showLocationData();
            this.startAutoRefresh();
            
        } catch (error) {
            console.error('Error loading location data:', error);
            this.showError('Unable to load location data. Please check your internet connection and try again.');
        }
    }

    async getWeatherData(lat, lon) {
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,relative_humidity_2m,apparent_temperature,precipitation,weather_code,wind_speed_10m,wind_direction_10m&hourly=temperature_2m,precipitation_probability&daily=temperature_2m_max,temperature_2m_min,precipitation_sum&timezone=auto`;
        
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`Weather API error: ${response.status}`);
        }
        
        return await response.json();
    }

    async getEarthquakeData(lat, lon) {
        const endDate = new Date().toISOString().split('T')[0];
        const startDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
        
        const url = `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&starttime=${startDate}&endtime=${endDate}&latitude=${lat}&longitude=${lon}&maxradiuskm=100&minmagnitude=3.0`;
        
        const response = await fetch(url);
        if (!response.ok) {
            throw new Error(`Earthquake API error: ${response.status}`);
        }
        
        return await response.json();
    }

    displayLocationData(lat, lon, name, weatherData, earthquakeData) {
        // Location info
        this.setElementText('locationName', name.split(',')[0]);
        this.setElementText('locationCoords', `${lat.toFixed(4)}°, ${lon.toFixed(4)}°`);
        
        // Time info
        const timezone = weatherData.timezone || 'UTC';
        const localTime = new Date().toLocaleTimeString('en-US', {
            timeZone: timezone,
            hour12: false,
            hour: '2-digit',
            minute: '2-digit'
        });
        
        this.setElementText('localTime', localTime);
        this.setElementText('timezone', timezone);
        this.setElementText('timeDifference', this.calculateTimeDifference(timezone));
        
        // Weather info
        this.displayWeatherData(weatherData);
        
        // Earthquake info
        this.displayEarthquakeData(earthquakeData);
        
        // Safety assessment
        this.displaySafetyAssessment(weatherData, earthquakeData);
        
        // Update footer
        this.setElementText('lastUpdated', new Date().toLocaleTimeString());
        this.updateNextRefreshTime();
    }

    setElementText(id, text) {
        const element = document.getElementById(id);
        if (element) {
            element.textContent = text;
        }
    }

    displayWeatherData(data) {
        const current = data.current;
        const weatherCode = current.weather_code;
        const weather = this.weatherCodes[weatherCode] || { description: 'Unknown', icon: '❓' };
        
        this.setElementText('weatherIcon', weather.icon);
        this.setElementText('temperature', Math.round(current.temperature_2m));
        this.setElementText('weatherDescription', weather.description);
        this.setElementText('feelsLike', `${Math.round(current.apparent_temperature)}°C`);
        this.setElementText('humidity', `${current.relative_humidity_2m}%`);
        this.setElementText('windSpeed', `${Math.round(current.wind_speed_10m)} km/h`);
        this.setElementText('precipitation', `${current.precipitation} mm`);
    }

    displayEarthquakeData(data) {
        const container = document.getElementById('earthquakeList');
        if (!container) return;
        
        const earthquakes = data.features || [];
        
        if (earthquakes.length === 0) {
            container.innerHTML = '<div class="no-earthquakes">✅ No significant earthquakes in the past 7 days</div>';
            return;
        }
        
        // Sort by magnitude (descending)
        earthquakes.sort((a, b) => b.properties.mag - a.properties.mag);
        
        container.innerHTML = earthquakes.map(eq => {
            const props = eq.properties;
            const coords = eq.geometry.coordinates;
            const magnitude = props.mag.toFixed(1);
            const time = new Date(props.time).toLocaleDateString();
            const distance = this.calculateDistance(
                this.currentLocation.lat, this.currentLocation.lon,
                coords[1], coords[0]
            ).toFixed(0);
            
            let magnitudeClass = 'low';
            if (magnitude >= 6.0) magnitudeClass = 'high';
            else if (magnitude >= 4.0) magnitudeClass = 'medium';
            
            return `
                <div class="earthquake-item">
                    <div class="earthquake-details">
                        <div class="earthquake-magnitude ${magnitudeClass}">M ${magnitude}</div>
                        <div class="earthquake-location">${props.place}</div>
                        <div class="earthquake-time">${time}</div>
                    </div>
                    <div class="earthquake-distance">${distance} km</div>
                </div>
            `;
        }).join('');
    }

    displaySafetyAssessment(weatherData, earthquakeData) {
        const weatherSafety = this.assessWeatherSafety(weatherData);
        const seismicSafety = this.assessSeismicSafety(earthquakeData);
        const overallSafety = this.getOverallSafety(weatherSafety.level, seismicSafety.level);
        
        // Update weather safety
        const weatherSafetyEl = document.getElementById('weatherSafety');
        if (weatherSafetyEl) {
            weatherSafetyEl.textContent = weatherSafety.status;
            weatherSafetyEl.className = `factor-status ${weatherSafety.level}`;
        }
        
        // Update seismic safety
        const seismicSafetyEl = document.getElementById('seismicSafety');
        if (seismicSafetyEl) {
            seismicSafetyEl.textContent = seismicSafety.status;
            seismicSafetyEl.className = `factor-status ${seismicSafety.level}`;
        }
        
        // Update overall safety
        const safetyIndicator = document.getElementById('safetyIndicator');
        if (safetyIndicator) {
            safetyIndicator.className = `safety-indicator ${overallSafety.level}`;
        }
        
        this.setElementText('safetyLevel', overallSafety.status);
        this.setElementText('safetyIcon', overallSafety.icon);
        this.setElementText('safetyNote', overallSafety.note);
    }

    assessWeatherSafety(data) {
        const current = data.current;
        const temp = current.temperature_2m;
        const wind = current.wind_speed_10m;
        const precipitation = current.precipitation;
        const weatherCode = current.weather_code;
        
        // Severe weather codes
        const severeWeatherCodes = [82, 95, 96, 99]; // Violent rain, thunderstorms
        
        if (severeWeatherCodes.includes(weatherCode) || 
            temp < -10 || temp > 40 || 
            wind > 50 || 
            precipitation > 20) {
            return { level: 'unsafe', status: 'Unsafe' };
        }
        
        if (temp < 0 || temp > 35 || 
            wind > 25 || 
            precipitation > 5 ||
            [61, 63, 65, 71, 73, 75, 80, 81].includes(weatherCode)) {
            return { level: 'caution', status: 'Caution' };
        }
        
        return { level: 'safe', status: 'Safe' };
    }

    assessSeismicSafety(data) {
        const earthquakes = data.features || [];
        
        // Check for recent significant earthquakes
        const significantEarthquakes = earthquakes.filter(eq => eq.properties.mag >= 4.0);
        
        if (significantEarthquakes.length === 0) {
            return { level: 'safe', status: 'Safe' };
        }
        
        const maxMagnitude = Math.max(...significantEarthquakes.map(eq => eq.properties.mag));
        
        if (maxMagnitude >= 6.0) {
            return { level: 'unsafe', status: 'Unsafe' };
        }
        
        return { level: 'caution', status: 'Caution' };
    }

    getOverallSafety(weatherLevel, seismicLevel) {
        const levels = { safe: 0, caution: 1, unsafe: 2 };
        const maxLevel = Math.max(levels[weatherLevel], levels[seismicLevel]);
        
        switch (maxLevel) {
            case 0:
                return {
                    level: 'safe',
                    status: 'Safe',
                    icon: '✅',
                    note: 'Current conditions are favorable for travel and outdoor activities.'
                };
            case 1:
                return {
                    level: 'caution',
                    status: 'Caution',
                    icon: '⚠️',
                    note: 'Some risk factors present. Exercise caution and stay informed about current conditions.'
                };
            case 2:
                return {
                    level: 'unsafe',
                    status: 'Unsafe',
                    icon: '⛔',
                    note: 'Significant risk factors detected. Consider postponing travel to this location.'
                };
        }
    }

    // Utility Functions
    calculateDistance(lat1, lon1, lat2, lon2) {
        const R = 6371; // Earth's radius in km
        const dLat = (lat2 - lat1) * Math.PI / 180;
        const dLon = (lon2 - lon1) * Math.PI / 180;
        const a = Math.sin(dLat / 2) * Math.sin(dLat / 2) +
                  Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
                  Math.sin(dLon / 2) * Math.sin(dLon / 2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        return R * c;
    }

    // State Management
    showLoading() {
        this.setElementVisibility('welcomeState', false);
        this.setElementVisibility('errorState', false);
        this.setElementVisibility('locationData', false);
        this.setElementVisibility('loadingState', true);
    }

    showLocationData() {
        this.setElementVisibility('welcomeState', false);
        this.setElementVisibility('errorState', false);
        this.setElementVisibility('loadingState', false);
        this.setElementVisibility('locationData', true);
    }

    showError(message) {
        this.setElementVisibility('welcomeState', false);
        this.setElementVisibility('loadingState', false);
        this.setElementVisibility('locationData', false);
        this.setElementVisibility('errorState', true);
        this.setElementText('errorMessage', message);
    }

    setElementVisibility(id, visible) {
        const element = document.getElementById(id);
        if (element) {
            if (visible) {
                element.classList.remove('hidden');
            } else {
                element.classList.add('hidden');
            }
        }
    }

    retryLastRequest() {
        if (this.lastRequest) {
            this.loadLocationData(
                this.lastRequest.lat,
                this.lastRequest.lon,
                this.lastRequest.name
            );
        }
    }

    // Auto-refresh
    startAutoRefresh() {
        if (this.refreshInterval) {
            clearInterval(this.refreshInterval);
        }
        
        this.refreshInterval = setInterval(() => {
            if (this.currentLocation) {
                console.log('Auto-refreshing data...');
                this.loadLocationData(
                    this.currentLocation.lat,
                    this.currentLocation.lon,
                    this.currentLocation.name
                );
            }
        }, 5 * 60 * 1000); // 5 minutes
        
        this.updateNextRefreshTime();
    }

    updateNextRefreshTime() {
        const nextRefresh = new Date(Date.now() + 5 * 60 * 1000);
        this.setElementText('nextRefresh', nextRefresh.toLocaleTimeString('en-US', {
            hour12: false,
            hour: '2-digit',
            minute: '2-digit'
        }));
    }

    // Local Storage
    saveLastLocation(location) {
        try {
            localStorage.setItem('lastLocation', JSON.stringify(location));
        } catch (error) {
            console.error('Failed to save location:', error);
        }
    }

    getLastLocation() {
        try {
            const saved = localStorage.getItem('lastLocation');
            return saved ? JSON.parse(saved) : null;
        } catch (error) {
            console.error('Failed to load saved location:', error);
            return null;
        }
    }
}

// Initialize the application
document.addEventListener('DOMContentLoaded', () => {
    try {
        new GeoSync();
    } catch (error) {
        console.error('Failed to initialize GeoSync:', error);
    }
});