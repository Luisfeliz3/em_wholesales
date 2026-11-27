import axios from 'axios';

// Determine API base URL based on environment
const getBaseURL = () => {
  // ALWAYS use the environment variable in production
  // This fixes the issue where production was using '/api' (calling itself)
  if (process.env.NODE_ENV === 'production') {
    // Use the environment variable or fall back to EC2 backend
    return process.env.REACT_APP_API_URL || 'http://98.84.104.122:4000/api';
  }
  // In development, use the backend server
  return process.env.REACT_APP_API_URL || 'http://localhost:4000/api';
};

// Create axios instance
const API = axios.create({
  baseURL: getBaseURL(),
  timeout: 30000, // Increased timeout for slower connections
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor
API.interceptors.request.use(
  (config) => {
    const userInfo = localStorage.getItem('userInfo');
    if (userInfo) {
      try {
        const { token } = JSON.parse(userInfo);
        if (token) {
          config.headers.Authorization = `Bearer ${token}`;
        }
      } catch (error) {
        console.error('Error parsing userInfo:', error);
      }
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  }
);

// Response interceptor
API.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('userInfo');
      // Don't redirect automatically to avoid loops
    }
    return Promise.reject(error);
  }
);

// Add this for debugging (remove after confirming it works)
console.log('🔧 API Base URL:', getBaseURL());
console.log('🔧 Environment:', process.env.NODE_ENV);

export default API;