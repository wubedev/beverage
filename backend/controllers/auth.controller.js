'use strict';

const { z } = require('zod');
const authService = require('../services/auth.service');
const emailService = require('../services/email.service');
const { sendError } = require('../utils/errorResponse');

const loginSchema = z.object({
  email: z.string().trim().min(1, 'Email or username is required'),
  password: z.string().min(1, 'Password is required'),
}).strict();

const registerSchema = z.object({
  username: z.string().trim().min(1, 'Username is required'),
  email: z.string().trim().toLowerCase().email('Valid email is required'),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  full_name: z.string().trim().min(1, 'Full name is required'),
  phone: z.string().trim().optional(),
}).strict();

const updateUserSchema = z.object({
  full_name: z.string().trim().min(1).optional(),
  username: z.string().trim().min(1).optional(),
  email: z.string().trim().toLowerCase().email().optional(),
  phone: z.string().nullable().optional(),
  role: z.enum(['admin', 'manager', 'staff', 'retailer', 'driver']).optional(),
  is_active: z.boolean().optional(),
  password: z.string().min(8).optional(),
  generate_temporary_password: z.boolean().optional(),
  must_change_password: z.boolean().optional(),
}).strict();

const changePasswordSchema = z.object({
  current_password: z.string().min(1, 'Current password is required'),
  new_password: z.string().min(8, 'New password must be at least 8 characters'),
}).strict();

const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please enter a valid email address'),
}).strict();

const verifyResetTokenSchema = z.object({
  token: z.string().trim().optional(),
  email: z.string().trim().toLowerCase().email('Valid email is required').optional(),
  code: z.string().trim().regex(/^\d{6}$/, 'Verification code must be 6 digits').optional(),
}).strict().refine(
  (d) => Boolean(d.token && d.token.trim()) || (Boolean(d.email) && Boolean(d.code)),
  { message: 'Provide either a reset token or your registered email and 6-digit code' }
);

const resetPasswordSchema = z.object({
  token: z.string().trim().optional(),
  email: z.string().trim().toLowerCase().email('Valid email is required').optional(),
  code: z.string().trim().regex(/^\d{6}$/, 'Verification code must be 6 digits').optional(),
  new_password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .regex(/[A-Za-z]/, 'Password must include at least one letter')
    .regex(/\d/, 'Password must include at least one number'),
  confirm_password: z.string().optional(),
}).strict()
  .refine(
    (d) => Boolean(d.token && d.token.trim()) || (Boolean(d.email) && Boolean(d.code)),
    { message: 'Provide either a reset token or your registered email and 6-digit code' }
  )
  .refine(
    (d) => d.confirm_password === undefined || d.new_password === d.confirm_password,
    { message: 'Passwords do not match' }
  );

const resetUserEmailSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please enter a valid recovery email address'),
  send_verification_email: z.boolean().optional(),
  reason: z.string().trim().max(300).optional(),
}).strict();

const verifyEmailSchema = z.object({
  token: z.string().trim().min(1, 'Verification token is required'),
}).strict();

const resendVerificationSchema = z.object({
  email: z.string().trim().toLowerCase().email('Please enter a valid email address'),
}).strict();

const initiateRecoverySchema = z.object({
  reason: z.string().trim().max(300).optional(),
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
        message: (err.issues || err.errors || []).map((e) => e.message).join('; '),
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
        message: (err.issues || err.errors || []).map((e) => e.message).join('; '),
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
    const updated = await authService.updateUser(targetId, data, req.user.user_id);
    const { temporary_password, ...user } = updated;
    res.json({
      success: true,
      data: user,
      ...(temporary_password ? { temporary_password } : {}),
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({
        success: false,
        code: 'BAD_INPUT',
        message: (err.issues || err.errors || []).map((e) => e.message).join('; '),
      });
    }
    sendError(res, err, 'updateUser');
  }
}

async function resetUserEmail(req, res) {
  try {
    const targetId = parseInt(req.params.id, 10);
    if (isNaN(targetId)) {
      return res.status(400).json({
        success: false,
        code: 'BAD_INPUT',
        message: 'Invalid user ID',
      });
    }
    const data = resetUserEmailSchema.parse(req.body);
    const result = await authService.resetUserEmail(targetId, data, req.user.user_id);
    res.json({
      success: true,
      data: result.user,
      verification_email_sent: result.verification_email_sent,
      ...(result.verification_email_notice ? { verification_email_notice: result.verification_email_notice } : {}),
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({
        success: false,
        code: 'BAD_INPUT',
        message: (err.issues || err.errors || []).map((e) => e.message).join('; '),
      });
    }
    sendError(res, err, 'resetUserEmail');
  }
}

async function initiateRecovery(req, res) {
  try {
    const targetId = parseInt(req.params.id, 10);
    if (isNaN(targetId)) {
      return res.status(400).json({
        success: false,
        code: 'BAD_INPUT',
        message: 'Invalid user ID',
      });
    }
    const data = initiateRecoverySchema.parse(req.body || {});
    const result = await authService.initiatePrivilegedRecovery(
      targetId,
      { reason: data.reason, requestIp: req.ip },
      req.user.user_id
    );
    res.json({ success: true, message: result.message, data: result });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({
        success: false,
        code: 'BAD_INPUT',
        message: (err.issues || err.errors || []).map((e) => e.message).join('; '),
      });
    }
    sendError(res, err, 'initiateRecovery');
  }
}

async function createUser(req, res) {
  try {
    const schema = z.object({
      username: z.string().trim().min(1, 'Username is required'),
      email: z.string().trim().toLowerCase().email('Valid email is required'),
      password: z.string().min(8, 'Password must be at least 8 characters').optional(),
      generate_temporary_password: z.boolean().optional(),
      full_name: z.string().min(1, 'Full name is required'),
      phone: z.string().optional(),
      vehicle_label: z.string().trim().max(100).optional(),
      role: z.enum(['admin', 'manager', 'staff', 'retailer', 'driver']),
    }).strict().refine((d) => Boolean(d.password) || Boolean(d.generate_temporary_password), {
      message: 'Either password (min 8 chars) or generate_temporary_password=true is required',
    });

    const data = schema.parse(req.body);
    // All newly admin-provisioned accounts require a forced first-login password change
    const created = await authService.register({
      ...data,
      must_change_password: true,
      actorUserId: req.user.user_id,
    });
    const { temporary_password, ...user } = created;
    res.status(201).json({
      success: true,
      data: user,
      ...(temporary_password ? { temporary_password } : {}),
    });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({
        success: false,
        code: 'BAD_INPUT',
        message: (err.issues || err.errors || []).map((e) => e.message).join('; '),
      });
    }
    sendError(res, err, 'createUser');
  }
}

async function changePassword(req, res) {
  try {
    const data = changePasswordSchema.parse(req.body);
    const result = await authService.changePassword(req.user.user_id, data);
    res.json({ success: true, data: result });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({
        success: false,
        code: 'BAD_INPUT',
        message: (err.issues || err.errors || []).map((e) => e.message).join('; '),
      });
    }
    sendError(res, err, 'changePassword');
  }
}

async function sendUserVerification(req, res) {
  try {
    const targetId = parseInt(req.params.id, 10);
    if (isNaN(targetId)) {
      return res.status(400).json({
        success: false,
        code: 'BAD_INPUT',
        message: 'Invalid user ID',
      });
    }
    const result = await authService.sendVerificationForUser(targetId, req.user.user_id, req.ip);
    res.json({ success: true, message: result.message, data: result });
  } catch (err) {
    sendError(res, err, 'sendUserVerification');
  }
}

async function verifyEmail(req, res) {
  try {
    const data = verifyEmailSchema.parse(req.body);
    const result = await authService.verifyEmailToken({
      token: data.token,
      requestIp: req.ip,
    });
    res.json({ success: true, message: result.message, data: result });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({
        success: false,
        code: 'BAD_INPUT',
        message: (err.issues || err.errors || []).map((e) => e.message).join('; '),
      });
    }
    sendError(res, err, 'verifyEmail');
  }
}

async function resendVerification(req, res) {
  try {
    const data = resendVerificationSchema.parse(req.body);
    const result = await authService.resendVerificationEmail({
      email: data.email,
      requestIp: req.ip,
    });
    res.json({ success: true, message: result.message, data: result });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({
        success: false,
        code: 'BAD_INPUT',
        message: (err.issues || err.errors || []).map((e) => e.message).join('; '),
      });
    }
    sendError(res, err, 'resendVerification');
  }
}

async function forgotPassword(req, res) {
  try {
    const data = forgotPasswordSchema.parse(req.body);
    const result = await authService.requestPasswordReset({
      email: data.email,
      requestIp: req.ip,
    });
    res.json({ success: true, message: result.message, data: result });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({
        success: false,
        code: 'BAD_INPUT',
        message: (err.issues || err.errors || []).map((e) => e.message).join('; '),
      });
    }
    sendError(res, err, 'forgotPassword');
  }
}

async function verifyResetToken(req, res) {
  try {
    const data = verifyResetTokenSchema.parse(req.body);
    const result = await authService.verifyPasswordResetToken({
      token: data.token,
      email: data.email,
      code: data.code,
    });
    res.json({ success: true, data: result });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({
        success: false,
        code: 'BAD_INPUT',
        message: (err.issues || err.errors || []).map((e) => e.message).join('; '),
      });
    }
    sendError(res, err, 'verifyResetToken');
  }
}

async function resetPassword(req, res) {
  try {
    const data = resetPasswordSchema.parse(req.body);
    const result = await authService.resetPasswordWithToken({
      token: data.token,
      email: data.email,
      code: data.code,
      new_password: data.new_password,
      requestIp: req.ip,
    });
    res.json({ success: true, message: result.message, data: result });
  } catch (err) {
    if (err instanceof z.ZodError) {
      return res.status(400).json({
        success: false,
        code: 'BAD_INPUT',
        message: (err.issues || err.errors || []).map((e) => e.message).join('; '),
      });
    }
    sendError(res, err, 'resetPassword');
  }
}

async function getEmailStatus(_req, res) {
  res.json({
    success: true,
    data: emailService.getEmailConfigSummary(),
  });
}

module.exports = {
  login,
  register,
  getProfile,
  getEmailStatus,
  listUsers,
  updateUser,
  resetUserEmail,
  sendUserVerification,
  initiateRecovery,
  createUser,
  changePassword,
  verifyEmail,
  resendVerification,
  forgotPassword,
  verifyResetToken,
  resetPassword,
};
