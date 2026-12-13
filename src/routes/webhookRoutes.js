import express from 'express';
import verifyMetaSignature from '../middlewares/verifyMetaSignature.js';
import { verifyWebhook, receiveWebhookEvent, receiveWebsiteLead } from '../controllers/webhookController.js';
import { websiteLeadLimit, dropBots } from '../middlewares/webhookGuard.js';
import { exotelCallback } from '../controllers/activityController.js';

const router = express.Router();

// Meta Lead Ads
router.get('/meta', verifyWebhook);
router.post('/meta', verifyMetaSignature, receiveWebhookEvent);

// Website / landing page / portal forms (protected by WEBSITE_WEBHOOK_KEY)
router.post('/website', websiteLeadLimit, dropBots, receiveWebsiteLead);

// Cloud telephony status callbacks
router.post('/telephony/exotel', exotelCallback);

export default router;
