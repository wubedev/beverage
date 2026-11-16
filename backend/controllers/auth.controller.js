'use strict';

const { z } = require('zod');
const authService = require('../services/auth.service');
const { sendError } = require('../utils/errorResponse');

const loginSchema = z.object({
  email: z.string().email('Valid email is required'),
  password: z.string().min(1, 'Password is required'),
}).strict();

const registerSchema = z.object({
  username: z.string().min(1, 'Username is required'),
  email: z.string().email('Valid email is required'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  full_name: z.string().min(1, 'Full name is required'),
  phone: z.string().optional(),
}).strict();

const updateUserSchema = z.object({
  full_name: z.string().min(1).optional(),
  username: z.string().min(1).optional(),
  email: z.string().email().optional(),
  phone: z.string().optional(),
  role: z.enum(['admin', 'manager', 'staff', 'retailer', 'driver']).optional(),
  is_active: z.boolean().optional(),
  password: z.string().min(8).optional(),
}).strict();

async function login(req, res) {
  try {
    const data = loginSchema.parse(req.body);
    const result = await authService.login(data.email, data.password);
    res.json({ success: true, data: result });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({
        success: false,
        code: 'BAD_INPUT',
        message: err.errors.map((e) => e.message).join('; '),
      });
    }
    sendError(res, err, 'login');
  }
}

async function register(req, res) {
  try {
    const data = registerSchema.parse(req.body);
    const user = await authService.register({ ...data, role: 'retailer' });
    res.status(201).json({ success: true, data: user });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({
        success: false,
        code: 'BAD_INPUT',
        message: err.errors.map((e) => e.message).join('; '),
      });
    }
    sendError(res, err, 'register');
  }
}

async function getProfile(req, res) {
  try {
    const user = await authService.getProfile(req.user.user_id);
    res.json({ success: true, data: user });
  } catch (err) {
    sendError(res, err, 'getProfile');
  }
}

async function listUsers(req, res) {
  try {
    const users = await authService.listUsers();
    res.json({ success: true, data: users });
  } catch (err) {
    sendError(res, err, 'listUsers');
  }
}

async function updateUser(req, res) {
  try {
    const targetId = parseInt(req.params.id, 10);
    if (isNaN(targetId)) {
      return res.status(400).json({
        success: false,
        code: 'BAD_INPUT',
        message: 'Invalid user ID',
      });
    }
    const data = updateUserSchema.parse(req.body);
    const user = await authService.updateUser(targetId, data, req.user.user_id);
    res.json({ success: true, data: user });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({
        success: false,
        code: 'BAD_INPUT',
        message: err.errors.map((e) => e.message).join('; '),
      });
    }
    sendError(res, err, 'updateUser');
  }
}

async function createUser(req, res) {
  try {
    const schema = z.object({
      username: z.string().min(1, 'Username is required'),
      email: z.string().email('Valid email is required'),
      password: z.string().min(8, 'Password must be at least 8 characters'),
      full_name: z.string().min(1, 'Full name is required'),
      phone: z.string().optional(),
      role: z.enum(['admin', 'manager', 'staff', 'retailer', 'driver']),
    }).strict();

    const data = schema.parse(req.body);
    const user = await authService.register(data);
    res.status(201).json({ success: true, data: user });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({
        success: false,
        code: 'BAD_INPUT',
        message: err.errors.map((e) => e.message).join('; '),
      });
    }
    sendError(res, err, 'createUser');
  }
}

module.exports = { login, register, getProfile, listUsers, updateUser, createUser };
