import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import Workspace from '../models/Workspace.js';
import { env } from '../config/env.js';

const EMAIL_REGEX = /^\S+@\S+\.\S+$/;

/**
 * Register a new user and auto-create an initial workspace.
 * POST /api/auth/register
 */
export const register = async (req, res, next) => {
  try {
    const { name, email, password } = req.body;

    // 1. Validate required fields
    if (!name || typeof name !== 'string' || !name.trim()) {
      return res.status(400).json({ error: 'Name is required' });
    }
    if (!email || typeof email !== 'string' || !email.trim()) {
      return res.status(400).json({ error: 'Email is required' });
    }
    if (!password || typeof password !== 'string') {
      return res.status(400).json({ error: 'Password is required' });
    }

    const trimmedName = name.trim();
    const normalizedEmail = email.trim().toLowerCase();

    if (!EMAIL_REGEX.test(normalizedEmail)) {
      return res.status(400).json({ error: 'Please provide a valid email address' });
    }

    if (password.length < 6) {
      return res.status(400).json({ error: 'Password must be at least 6 characters long' });
    }

    // 2. Check if email already exists
    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return res.status(409).json({ error: 'An account with this email already exists' });
    }

    // 3. Hash password using bcrypt
    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    // 4. Create User instance
    const user = new User({
      name: trimmedName,
      email: normalizedEmail,
      password: hashedPassword,
    });

    // 5. Automatically create a Workspace for the registered user
    const workspace = new Workspace({
      name: `${trimmedName}'s Workspace`,
      ownerId: user._id,
    });

    try {
      await workspace.save();
      user.workspaceId = workspace._id;
      await user.save();
    } catch (saveError) {
      // Rollback workspace if user creation failed
      if (workspace._id) {
        await Workspace.findByIdAndDelete(workspace._id).catch(() => {});
      }
      throw saveError;
    }

    // 6. Return safe response without password
    return res.status(201).json({
      message: 'User registered successfully',
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        workspaceId: user.workspaceId,
        createdAt: user.createdAt,
      },
      workspace: {
        id: workspace._id,
        name: workspace.name,
      },
    });
  } catch (error) {
    next(error);
  }
};

/**
 * Authenticate user credentials and return a JWT access token.
 * POST /api/auth/login
 */
export const login = async (req, res, next) => {
  try {
    const { email, password } = req.body;

    // Validate required fields
    if (!email || !password) {
      return res.status(400).json({ error: 'Email and password are required' });
    }

    const normalizedEmail = String(email).trim().toLowerCase();

    // Find user by email
    const user = await User.findOne({ email: normalizedEmail });
    if (!user) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    // Verify password hash
    const isMatch = await bcrypt.compare(String(password), user.password);
    if (!isMatch) {
      return res.status(401).json({ error: 'Invalid email or password' });
    }

    // Generate JWT access token
    const token = jwt.sign(
      {
        userId: user._id.toString(),
        workspaceId: user.workspaceId ? user.workspaceId.toString() : null,
        email: user.email,
      },
      env.JWT_SECRET,
      { expiresIn: env.JWT_EXPIRES_IN }
    );

    // Return token and safe user details
    return res.status(200).json({
      message: 'Login successful',
      token,
      user: {
        id: user._id,
        name: user.name,
        email: user.email,
        workspaceId: user.workspaceId,
      },
    });
  } catch (error) {
    next(error);
  }
};

export default {
  register,
  login,
};
