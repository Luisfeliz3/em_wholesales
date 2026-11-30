const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { randomBytes } = require('node:crypto');
const { OAuth2Client } = require('google-auth-library');
const User = require('../models/User');
const router = express.Router();

// Generate JWT Token
const generateToken = (id) => {
  return jwt.sign({ id }, process.env.JWT_SECRET 
, {
    expiresIn: '30d',
  });
};

// @desc    Register a new user
// @route   POST /api/auth/register
// @access  Public
router.post('/register', async (req, res) => {
  try {
    const { name, email, password } = req.body;

    // Check if user already exists
    const userExists = await User.findOne({ email });
    if (userExists) {
      return res.status(400).json({
        success: false,
        message: 'User already exists with this email'
      });
    }

    // Create new user
    const user = await User.create({
      name,
      email,
      password, // This will be hashed by the pre-save middleware
    });

    if (user) {
      res.status(201).json({
        success: true,
        data: {
          _id: user._id,
          name: user.name,
          email: user.email,
          isAdmin: user.isAdmin,
          token: generateToken(user._id),
        },
        message: 'User registered successfully'
      });
    }
  } catch (error) {
    console.error('Registration error:', error);
    res.status(400).json({
      success: false,
      message: error.message
    });
  }
});

// @desc    Login user
// @route   POST /api/auth/login
// @access  Public
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (typeof email !== 'string' || typeof password !== 'string' || !password) {
      return res.status(400).json({ success: false, message: 'Enter your email and password' });
    }

    const user = await User.findOne({ email: email.trim().toLowerCase() });
    if (user && await user.matchPassword(password)) {
      res.json({
        success: true,
        data: {
          _id: user._id,
          name: user.name,
          email: user.email,
          isAdmin: user.isAdmin,
          token: generateToken(user._id),
        },
        message: 'Login successful'
      });
    } else {
      res.status(401).json({
        success: false,
        message: 'Invalid email or password'
      });
    }
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({
      success: false,
      message: 'Server error during login'
    });
  }
});

const googleClient = new OAuth2Client();

router.post('/google', async (req, res) => {
  const audience = process.env.GOOGLE_CLIENT_ID;
  const { credential } = req.body || {};
  if (!audience) {
    return res.status(503).json({ success: false, message: 'Google sign-in is not configured.' });
  }
  if (typeof credential !== 'string' || !credential || credential.length > 10000) {
    return res.status(400).json({ success: false, message: 'A Google sign-in credential is required.' });
  }

  let identity;
  try {
    identity = (await googleClient.verifyIdToken({ idToken: credential, audience })).getPayload();
  } catch {
    return res.status(401).json({ success: false, message: 'Google sign-in could not be verified. Please try again.' });
  }

  if (!identity?.sub || !identity.email || identity.email_verified !== true) {
    return res.status(401).json({ success: false, message: 'Use a Google account with a verified email address.' });
  }

  const email = identity.email.trim().toLowerCase();
  try {
    let user = await User.findOne({ googleSubject: identity.sub });
    if (!user) {
      if (await User.exists({ email })) {
        return res.status(409).json({ success: false, message: 'This email already has an account. Sign in with your existing password.' });
      }
      try {
        user = await User.create({
          googleSubject: identity.sub,
          name: identity.name?.trim() || email,
          email,
          password: randomBytes(32).toString('hex'),
        });
      } catch (error) {
        if (error.code !== 11000) throw error;
        user = await User.findOne({ googleSubject: identity.sub });
        if (!user) {
          return res.status(409).json({ success: false, message: 'This email already has an account. Sign in with your existing password.' });
        }
      }
    }
    res.json({
      success: true,
      data: { _id: user._id, name: user.name, email: user.email, isAdmin: user.isAdmin, token: generateToken(user._id) },
    });
  } catch {
    res.status(500).json({ success: false, message: 'Could not sign in with Google. Please try again.' });
  }
});

// @desc    Get user profile
// @route   GET /api/auth/profile
// @access  Private
router.get('/profile', async (req, res) => {
  try {
    // Get token from header
    const token = req.headers.authorization?.split(' ')[1];
    
    if (!token) {
      return res.status(401).json({
        success: false,
        message: 'No token provided'
      });
    }

    // Verify token
    const decoded = jwt.verify(token, process.env.JWT_SECRET ||
         '8f4d7a2e5c9b3a6f8e1d4c7b2a5e9f3c8a1b6d4e7f2c5a9b8e1d3f6a4c7e9b2d5f8a1c4e7b3d6f9a2c5e8b1d4f7a0c3e6b9d2f5a8c1e4b7d0f3a6c9b2d5e8f1a4c7b0d3e6');
    
    // Get user from token
    const user = await User.findById(decoded.id).select('-password');
    
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'User not found'
      });
    }

    res.json({
      success: true,
      data: user
    });
  } catch (error) {
    console.error('Profile error:', error);
    res.status(401).json({
      success: false,
      message: 'Invalid token'
    });
  }
});

module.exports = router;