'use strict';

const { z } = require('zod');
const assistantService = require('../services/assistant.service');
const { sendError } = require('../utils/errorResponse');

function handleZod(res, err, ctx) {
  if (err instanceof z.ZodError) {
    return res.status(400).json({ success: false, code: 'BAD_INPUT', message: err.errors.map(e => e.message).join('; ') });
  }
  sendError(res, err, ctx);
}

async function listTools(_req, res) {
  try {
    const data = assistantService.listTools();
    res.json({ success: true, data });
  } catch (err) { sendError(res, err, 'listTools'); }
}

async function runTool(req, res) {
  try {
    const schema = z.object({
      tool: z.string().min(1),
      params: z.record(z.any()).optional(),
    }).strict();
    const body = schema.parse(req.body);
    const data = await assistantService.runTool(body.tool, body.params || {});
    res.json({ success: true, data });
  } catch (err) { handleZod(res, err, 'runTool'); }
}

async function chat(req, res) {
  try {
    const schema = z.object({ message: z.string().min(1, 'Message is required') }).strict();
    const body = schema.parse(req.body);
    const response = await assistantService.chat(body.message);
    res.json({ success: true, data: { response } });
  } catch (err) { handleZod(res, err, 'assistantChat'); }
}

module.exports = { listTools, runTool, chat };
