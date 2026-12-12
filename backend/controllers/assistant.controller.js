'use strict';

const { z } = require('zod');
const assistantService = require('../services/assistant.service');
const { sendError } = require('../utils/errorResponse');

function handleZod(res, err, ctx) {
  if (err instanceof z.ZodError) {
    return res.status(400).json({
      success: false,
      code: 'BAD_INPUT',
      message: (err.issues || err.errors || []).map((e) => e.message).join('; '),
    });
  }
  return sendError(res, err, ctx);
}

const historyItemSchema = z.object({
  role: z.enum(['user', 'assistant']),
  text: z.string().trim().min(1).max(4000),
}).strict();

const chatSchema = z.object({
  message: z.string().trim().min(1, 'Message is required').max(2000, 'Message cannot exceed 2000 characters'),
  history: z.array(historyItemSchema).max(20).optional().default([]),
}).strict();

const runToolSchema = z.object({
  tool: z.string().trim().min(1),
  params: z.record(z.string(), z.any()).optional().default({}),
}).strict();

async function listTools(req, res) {
  try {
    const tools = assistantService.listTools(req.user?.role);
    const status = assistantService.getGeminiStatus();
    res.json({ success: true, data: { tools, status } });
  } catch (err) {
    sendError(res, err, 'listTools');
  }
}

async function runTool(req, res) {
  try {
    const body = runToolSchema.parse(req.body);
    const data = await assistantService.runTool(body.tool, body.params, req.user);
    res.json({ success: true, data });
  } catch (err) {
    handleZod(res, err, 'runTool');
  }
}

async function chat(req, res) {
  try {
    const body = chatSchema.parse(req.body);
    const result = await assistantService.chat({
      message: body.message,
      history: body.history,
      user: req.user,
    });
    res.json({ success: true, data: result });
  } catch (err) {
    handleZod(res, err, 'assistantChat');
  }
}

module.exports = { listTools, runTool, chat };
