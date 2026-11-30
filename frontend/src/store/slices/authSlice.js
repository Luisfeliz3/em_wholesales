import { createSlice, createAsyncThunk, isAnyOf } from "@reduxjs/toolkit";
import API from "../../utils/api";

// Get user info from localStorage
const userInfoFromStorage = localStorage.getItem("userInfo");
const initialState = {
  userInfo: userInfoFromStorage ? JSON.parse(userInfoFromStorage) : null,
  loading: false,
  error: null,
};

// Login user
export const login = createAsyncThunk(
  "auth/login",
  async ({ email, password }, { rejectWithValue }) => {
    try {
      console.log("🔐 Attempting login...");

      const { data } = await API.post("/auth/login", {
        email: email.toLowerCase().trim(),
        password,
      });
      const session = data?.data;
      if (!data?.success || typeof session?.token !== "string" || !session.token) {
        return rejectWithValue(data?.message || "The sign-in service returned an unexpected response. Please try again.");
      }

      return session;
    } catch (error) {
      // Handle different error types
      let errorMessage = "Login failed. Please try again.";

      if (error.code === "ERR_NETWORK") {
        errorMessage =
          "Cannot connect to server. Please check if backend is running.";
      } else if (error.response?.data?.message) {
        errorMessage = error.response.data.message;
      } else if (error.message) {
        errorMessage = error.message;
      }

      return rejectWithValue(errorMessage);
    }
  },
);

export const googleLogin = createAsyncThunk(
  "auth/googleLogin",
  async (credential, { rejectWithValue }) => {
    try {
      const { data } = await API.post("/auth/google", { credential });
      if (data?.success && data.data?.token) return data.data;
      return rejectWithValue("Google sign-in returned an unexpected response.");
    } catch (error) {
      return rejectWithValue(error.response?.data?.message || "Could not sign in with Google. Please try again.");
    }
  },
);

// Register user
export const register = createAsyncThunk(
  "auth/register",
  async ({ name, email, password }, { rejectWithValue }) => {
    try {
      console.log("👤 Attempting registration...");

      const { data } = await API.post("/auth/register", {
        name: name.trim(),
        email: email.toLowerCase().trim(),
        password,
      });

      if (data.success) {
        return data.data;
      } else {
        return rejectWithValue(data.message || "Registration failed");
      }
    } catch (error) {
      let errorMessage = "Registration failed. Please try again.";

      if (error.code === "ERR_NETWORK") {
        errorMessage =
          "Cannot connect to server. Please check if backend is running.";
      } else if (error.response?.data?.message) {
        errorMessage = error.response.data.message;
      } else if (error.message) {
        errorMessage = error.message;
      }

      return rejectWithValue(errorMessage);
    }
  },
);

const authSlice = createSlice({
  name: "auth",
  initialState,
  reducers: {
    logout: (state) => {
      localStorage.removeItem("userInfo");
      localStorage.removeItem("token");
      localStorage.removeItem("userToken");
      state.userInfo = null;
      state.loading = false;
      state.error = null;
      console.log("👋 User logged out");
    },
    clearError: (state) => {
      state.error = null;
    },
  },
  extraReducers: (builder) => {
    builder
      .addMatcher(isAnyOf(login.pending, register.pending, googleLogin.pending), state => {
        state.loading = true;
        state.error = null;
      })
      .addMatcher(isAnyOf(login.fulfilled, register.fulfilled, googleLogin.fulfilled), (state, action) => {
        state.loading = false;
        state.userInfo = action.payload;
        localStorage.setItem("token", action.payload.token);
        localStorage.setItem("userToken", action.payload.token);
        localStorage.setItem("userInfo", JSON.stringify(action.payload));
      })
      .addMatcher(isAnyOf(login.rejected, register.rejected, googleLogin.rejected), (state, action) => {
        state.loading = false;
        state.error = action.payload;
      });
  },
});

export const { logout, clearError } = authSlice.actions;
export default authSlice.reducer;
