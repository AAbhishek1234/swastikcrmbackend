import logger from '../config/logger.js';
import metaService from '../services/metaService.js';
import Lead from '../models/Lead.js';
import { applyAutoAssign } from '../services/assignmentService.js';
import { logActivity } from '../services/activityService.js';
import { categoryForService } from '../config/eyeCare.js';
import Activity from '../models/Activity.js';
import { normalisePhone } from '../utils/phone.js';
import { isPlausiblePhone, HONEYPOT_FIELD } from '../middlewares/webhookGuard.js';
import { sendSuccess } from '../utils/responseFormatter.js';
import { ForbiddenError, BadRequestError } from '../utils/errorHandler.js';

// 1. GET /webhook/meta - Verification endpoint called by Meta Developer Portal Setup
export const verifyWebhook = (req, res, next) => {
  try {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    const localVerifyToken = process.env.META_VERIFY_TOKEN || 'bhakti_verify';

    logger.info(`webhookController: Received Meta webhook verification request.`);
    logger.debug(`Params - Mode: ${mode}, Token: ${token}, Challenge: ${challenge}`);

    if (mode && token) {
      if (mode === 'subscribe' && token === localVerifyToken) {
        logger.info('✅ Meta Webhook verification succeeded! Echoing challenge back.');
        return res.status(200).send(challenge);
      } else {
        logger.error(`❌ Meta Webhook verification failed. Token mismatch. Expected: "${localVerifyToken}", Received: "${token}"`);
        throw new ForbiddenError('Webhook verification failed: Token mismatch');
      }
    }

    throw new BadRequestError('Webhook verification failed: Missing required query parameters');
  } catch (error) {
    next(error);
  }
};

// 2. POST /webhook/meta - Event ingestion endpoint called by Meta when ads form is submitted
export const receiveWebhookEvent = async (req, res, next) => {
  try {
    const body = req.body;

    logger.info(`webhookController: Received Meta event callback body: ${JSON.stringify(body)}`);

    // Must verify object matches page
    if (body.object !== 'page') {
      logger.warn(`webhookController: Ignored non-page object type: "${body.object}"`);
      return sendSuccess(res, 'Ignored non-page webhook event object');
    }

    const entries = body.entry;
    if (!Array.isArray(entries)) {
      throw new BadRequestError('Invalid webhook payload: Missing entry array');
    }

    // Process all entries and change items asynchronously
    for (const entry of entries) {
      const changes = entry.changes;
      if (!Array.isArray(changes)) continue;

      for (const change of changes) {
        if (change.field === 'leadgen') {
          const leadgenValue = change.value;
          const leadgenId = leadgenValue?.leadgen_id;

          if (!leadgenId) {
            logger.warn('webhookController: change field matches "leadgen" but leadgen_id is missing.');
            continue;
          }

          logger.info(`webhookController: Found valid leadgen event. leadgen_id = ${leadgenId}`);

          // A. Double-check if this leadgenId has already been parsed and saved
          const existingLead = await Lead.findOne({ metaLeadgenId: leadgenId });
          if (existingLead) {
            logger.info(`webhookController: Duplicate event skipped. Lead already exists in MongoDB with leadgen_id: ${leadgenId}`);
            continue;
          }

          // B. Fetch actual detailed lead contents from Meta Graph API
          const rawLeadData = await metaService.fetchLeadData(leadgenId);

          // C. Transform flat key-values into our CRM format
          const transformedLead = metaService.transformLeadData(rawLeadData);

          // D. Repeat enquiry from a known phone number: log it on the existing lead instead of duplicating.
          const samePhone = transformedLead.phone !== '0000000000' && await Lead.findOne({ phone: transformedLead.phone });
          if (samePhone) {
            samePhone.enquiryCount = (samePhone.enquiryCount || 1) + 1;
            await samePhone.save();
            await logActivity({ lead: samePhone, type: 'enquiry', message: `Repeat enquiry via Meta (${transformedLead.campaignName})`, meta: { leadgenId } });
            logger.info(`webhookController: repeat enquiry for existing lead ${samePhone._id}`);
            continue;
          }

          // E. Store the CRM record inside MongoDB, distributing it to the next agent if auto-assign is on
          const newLead = new Lead(transformedLead);
          newLead.history.push({ status: 'New', changedBy: 'System (Meta Webhook)', comment: 'Lead received from Meta Lead Ads' });
          await applyAutoAssign(newLead);
          await newLead.save();
          await logActivity({ lead: newLead, type: 'lead_created', message: `Lead received from Meta (${newLead.campaignName})` });

          logger.info(`✅ Successfully processed and saved Meta lead: "${newLead.name}" (${newLead.phone})`);

        }
      }
    }

    // Always respond with a 200 OK to Meta quickly so they don't retry the request
    return sendSuccess(res, 'Meta Webhook Event parsed and processed successfully');
  } catch (error) {
    // If webhook processing fails, log it but return 200/OK with error info so Facebook doesn't disable our webhook.
    logger.error(`webhookController: Error processing Meta Webhook: ${error.message}`);
    return sendSuccess(res, `Webhook received but error occurred during processing: ${error.message}`);
  }
};

/**
 * POST /webhook/website — capture leads from a website, landing page or any portal form.
 * Auth: header `x-api-key` (or ?key=) must equal WEBSITE_WEBHOOK_KEY.
 * Body: { name, phone, email?, city? (or location), age?, gender?, service? (or treatment), disease?,
 *         preferredDate?, source?, campaign?, message?, ...anything else → customFields }
 */
export const receiveWebsiteLead = async (req, res, next) => {
  try {
    const expected = process.env.WEBSITE_WEBHOOK_KEY;
    const key = req.headers['x-api-key'] || req.query.key;
    if (!expected || key !== expected) throw new ForbiddenError('Invalid or missing API key');

    const {
      name, phone, email, city, location, age, gender, service, treatment, disease, preferredDate,
      source, campaign, message, ...rest
    } = req.body || {};
    const cleanPhone = normalisePhone(phone);
    if (!isPlausiblePhone(cleanPhone)) throw new BadRequestError('A valid phone number is required');

    const existing = await Lead.findOne({ phone: cleanPhone });
    if (existing) {
      // Double click or a script repeating one number: count it once per 10 minutes.
      const recent = new Date(Date.now() - 10 * 60 * 1000);
      const justCame = existing.createdAt > recent
        || await Activity.exists({ lead: existing._id, type: 'enquiry', createdAt: { $gte: recent } });
      if (justCame) return sendSuccess(res, 'Enquiry recorded', { leadId: existing._id, duplicate: true });
      existing.enquiryCount = (existing.enquiryCount || 1) + 1;
      await existing.save();
      await logActivity({ lead: existing, type: 'enquiry', message: `Repeat enquiry via ${String(source || 'Website').slice(0, 60)}${message ? `: ${String(message).slice(0, 2000)}` : ''}` });
      return sendSuccess(res, 'Enquiry recorded', { leadId: existing._id, duplicate: true });
    }

    const customFields = {};
    for (const [k, v] of Object.entries(rest).slice(0, 20)) {
      if (k === HONEYPOT_FIELD || !/^[\w \-?]{1,60}$/.test(k)) continue; // odd names cannot be stored
      if (v !== null && v !== undefined && typeof v !== 'object') customFields[k] = String(v).slice(0, 1000);
    }
    if (message) customFields.message = String(message).slice(0, 2000);
    const chosenService = String(service || treatment || '').slice(0, 120);
    const ageNum = parseInt(age, 10);
    // A date without a time ("2026-12-20") is read as 11:00 local time instead of midnight UTC (5:30 am IST).
    const prefRaw = String(preferredDate || '').trim();
    const appointmentDate = prefRaw && !Number.isNaN(new Date(prefRaw).getTime())
      ? (/^\d{4}-\d{2}-\d{2}$/.test(prefRaw) ? new Date(`${prefRaw}T11:00:00`) : new Date(prefRaw))
      : null;

    const lead = new Lead({
      name: String(name || 'Website Visitor').slice(0, 200),
      phone: cleanPhone,
      email: String(email || '').slice(0, 200),
      city: String(city || location || '').slice(0, 120),
      source: String(source || 'Website').slice(0, 60),
      campaignName: String(campaign || '').slice(0, 200),
      age: Number.isFinite(ageNum) && ageNum > 0 && ageNum <= 120 ? ageNum : null,
      gender: gender ? String(gender).slice(0, 20) : '',
      service: chosenService,
      diseaseCategory: categoryForService(chosenService),
      diseaseName: disease ? String(disease).slice(0, 120) : '',
      appointmentType: 'Free Consultation',
      appointmentAt: appointmentDate,
      customFields,
      history: [{ status: 'New', changedBy: 'System (Website)', comment: 'Lead captured from website form' }],
    });
    await applyAutoAssign(lead);
    await lead.save();
    await logActivity({ lead, type: 'lead_created', message: `Lead captured from ${lead.source}` });
    return sendSuccess(res, 'Lead captured', { leadId: lead._id }, 201);
  } catch (error) {
    next(error);
  }
};
