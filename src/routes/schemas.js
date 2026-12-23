import { z } from 'zod';
import { TASK_TYPES } from '../models/Task.js';
import { normalisePhone } from '../utils/phone.js';

export const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, { message: 'Invalid Mongo ID format' });
export const idParams = z.object({ id: objectId });
const dateLike = z.union([z.string(), z.date()]).refine((v) => !Number.isNaN(new Date(v).getTime()), 'Invalid date');
const optDate = dateLike.nullable().optional().transform((v) => (v ? new Date(v) : v));
// '' or null clears the value; numbers may arrive as strings from forms.
const optAge = z.preprocess((v) => (v === '' ? null : v), z.coerce.number().int().min(0).max(120).nullable().optional());
const optStr = z.string().trim().optional();
// An Indian mobile number: 10 digits after "+91" / "0" / spaces are removed.
const tenDigitPhone = z.string().trim().refine((v) => /^\d{10}$/.test(normalisePhone(v)), 'Phone number must be 10 digits');

const leadFields = {
  name: z.string().trim().min(1, 'Name is required'),
  phone: z.string().trim().min(7, 'Phone number is required'),
  alternatePhone: z.string().optional(),
  email: z.string().trim().email('Enter a valid email').optional().or(z.literal('')),
  company: z.string().optional(),
  city: z.string().optional(),
  state: z.string().optional(),
  address: z.string().optional(),
  source: z.string().optional(),
  campaignName: z.string().optional(),
  adName: z.string().optional(),
  formName: z.string().optional(),
  priority: z.enum(['Low', 'Medium', 'High', 'Hot']).optional(),
  tags: z.array(z.string()).optional(),
  dealValue: z.coerce.number().min(0).optional(),
  lostReason: z.string().optional(),
  nextFollowUpAt: optDate,
  customFields: z.record(z.string(), z.any()).optional(),
  // Patient / eye-care details
  age: optAge,
  gender: optStr,
  service: optStr,
  diseaseCategory: optStr,
  diseaseName: optStr,
  appointmentType: optStr,
  appointmentAt: optDate,
  surgeryAt: optDate,
  surgeryCost: z.coerce.number().min(0).nullable().optional(),
  paymentMode: optStr,
  insuranceProvider: optStr,
  hospitalName: optStr,
  doctorName: optStr,
  referralAgent: optStr,
};

export const createLeadSchema = z.object({
  body: z.object({
    ...leadFields,
    // New leads from the "Add lead" form only (Meta / website / CSV leads come in through other routes; edits are not checked)
    phone: tenDigitPhone,
    hospitalName: z.string({ error: 'Hospital name is required' }).trim().min(1, 'Hospital name is required'),
    assignedUser: objectId.nullable().optional(),
  }).passthrough(),
});

export const updateLeadSchema = z.object({
  params: idParams,
  body: z.object(Object.fromEntries(Object.entries(leadFields).map(([k, v]) => [k, v.optional()]))),
});

export const statusSchema = z.object({
  params: idParams,
  body: z.object({ status: z.string().min(1), comment: z.string().optional(), lostReason: z.string().optional(), paymentMode: z.string().trim().optional(), surgeryAt: optDate, surgeryCost: z.coerce.number().min(0).optional(), changedBy: z.string().optional() }),
});

export const noteSchema = z.object({ params: idParams, body: z.object({ message: z.string().min(1, 'Message content is required'), author: z.string().optional(), fileIds: z.array(objectId).max(10).optional() }) });
export const noteEditSchema = z.object({ params: z.object({ id: objectId, noteId: objectId }), body: z.object({ message: z.string().min(1) }) });
export const noteDeleteSchema = z.object({ params: z.object({ id: objectId, noteId: objectId }) });

export const assignSchema = z.object({
  params: idParams,
  body: z.object({ userId: objectId.nullable().optional(), assignedTo: z.string().nullable().optional() }),
});

export const bulkSchema = z.object({
  body: z.object({
    ids: z.array(objectId).min(1, 'Select at least one lead').max(5000),
    action: z.enum(['assign', 'status', 'addTag', 'removeTag', 'priority', 'delete']),
    value: z.string().nullable().optional(),
  }),
});

export const importSchema = z.object({ body: z.object({ csvContent: z.string().min(1, 'CSV content is required') }) });

export const callLogSchema = z.object({
  params: idParams,
  body: z.object({
    outcome: z.string().min(1),
    duration: z.coerce.number().min(0).optional(),
    direction: z.enum(['inbound', 'outbound']).optional(),
    notes: z.string().optional(),
    nextFollowUpAt: optDate,
    newStatus: z.string().optional(),
    paymentMode: z.string().trim().optional(),
    surgeryAt: optDate,
    surgeryCost: z.coerce.number().min(0).optional(),
    activityId: objectId.optional(),
    fileIds: z.array(objectId).max(10).optional(),
    completeTask: z.boolean().optional(),
  }),
});

export const messageSchema = z.object({
  params: idParams,
  body: z.object({
    templateId: objectId.optional(),
    message: z.string().optional(),
    subject: z.string().optional(),
    viaApi: z.boolean().optional(),
    nextFollowUpAt: optDate,
  }).refine((b) => b.templateId || (b.message && b.message.trim()), 'Message or template is required'),
});

export const genericActivitySchema = z.object({
  params: idParams,
  body: z.object({
    type: z.enum(['meeting', 'site_visit', 'sms', 'whatsapp', 'email', 'call', 'note']),
    message: z.string().optional(),
    subject: z.string().optional(),
    outcome: z.string().optional(),
    occurredAt: optDate,
    nextFollowUpAt: optDate,
  }),
});

export const callSyncSchema = z.object({
  body: z.object({
    calls: z.array(z.object({
      phone: z.string(),
      direction: z.string().optional(),
      duration: z.coerce.number().optional(),
      startedAt: dateLike.optional(),
      outcome: z.string().optional(),
      recordingUrl: z.string().optional(),
      externalId: z.string().optional(),
    })).max(1000),
  }),
});

export const taskCreateSchema = z.object({
  body: z.object({
    title: z.string().optional(),
    type: z.enum(TASK_TYPES).optional(),
    description: z.string().optional(),
    dueAt: dateLike.transform((v) => new Date(v)),
    lead: objectId.nullable().optional(),
    assignedUser: objectId.nullable().optional(),
    priority: z.enum(['Low', 'Medium', 'High']).optional(),
  }),
});

export const taskUpdateSchema = z.object({
  params: idParams,
  body: z.object({
    title: z.string().optional(),
    type: z.enum(TASK_TYPES).optional(),
    description: z.string().optional(),
    dueAt: optDate,
    assignedUser: objectId.nullable().optional(),
    priority: z.enum(['Low', 'Medium', 'High']).optional(),
    status: z.enum(['Pending', 'Completed', 'Cancelled']).optional(),
    outcome: z.string().optional(),
  }),
});

export const taskCompleteSchema = z.object({
  params: idParams,
  body: z.object({ outcome: z.string().optional(), nextFollowUpAt: optDate }),
});

export const userCreateSchema = z.object({
  body: z.object({
    username: z.string().trim().min(3, 'Username must be at least 3 characters').regex(/^[a-zA-Z0-9._-]+$/, 'Only letters, numbers, dot, dash, underscore'),
    name: z.string().optional(),
    email: z.string().email(),
    phone: z.string().optional(),
    password: z.string().min(6, 'Password must be at least 6 characters'),
    role: z.enum(['admin', 'agent']).default('agent'),
    dailyCallTarget: z.coerce.number().min(0).optional(),
  }),
});

export const userUpdateSchema = z.object({
  params: idParams,
  body: z.object({
    name: z.string().optional(),
    email: z.string().email().optional(),
    phone: z.string().optional(),
    password: z.string().min(6).optional().or(z.literal('')),
    role: z.enum(['admin', 'agent']).optional(),
    isActive: z.boolean().optional(),
    dailyCallTarget: z.coerce.number().min(0).optional(),
  }),
});

export const profileSchema = z.object({
  body: z.object({
    name: z.string().optional(),
    email: z.string().email().optional(),
    phone: z.string().optional(),
    currentPassword: z.string().optional(),
    newPassword: z.string().min(6).optional(),
  }),
});

export const officeNetworkSchema = z.object({
  body: z.object({
    enabled: z.boolean(),
    ips: z.array(z.object({ ip: z.string().trim().min(1, 'IP is required').max(64), label: z.string().max(60).optional() })).max(50),
  }),
});

export const settingsSchema = z.object({
  body: z.object({
    companyName: z.string().optional(),
    stages: z.array(z.object({
      name: z.string().trim().min(1),
      color: z.string().default('#71717A'),
      category: z.enum(['open', 'won', 'lost']),
    })).optional(),
    renames: z.array(z.object({ from: z.string(), to: z.string() })).optional(),
    sources: z.array(z.string()).optional(),
    tags: z.array(z.string()).optional(),
    lostReasons: z.array(z.string()).optional(),
    customFields: z.array(z.object({
      key: z.string().trim().min(1).regex(/^[a-zA-Z0-9_]+$/, 'Field key: letters, numbers, underscore'),
      label: z.string().trim().min(1),
      type: z.enum(['text', 'number', 'date', 'select']),
      options: z.array(z.string()).default([]),
    })).optional(),
    autoAssign: z.object({ enabled: z.boolean(), userIds: z.array(objectId).optional() }).optional(),
    diseaseCatalog: z.array(z.object({
      category: z.string().trim().min(1),
      diseases: z.array(z.string().trim()).default([]),
    })).optional(),
    services: z.array(z.string()).optional(),
    appointmentTypes: z.array(z.string()).optional(),
    paymentModes: z.array(z.string()).optional(),
    hospitals: z.array(z.string()).optional(),
    doctors: z.array(z.object({
      name: z.string().trim().min(1),
      hospital: z.string().trim().optional().default(''),
      speciality: z.string().trim().optional().default(''),
    })).optional(),
  }),
});

export const templateSchema = z.object({
  body: z.object({
    name: z.string().trim().min(1),
    channel: z.enum(['whatsapp', 'email', 'sms']),
    subject: z.string().optional(),
    body: z.string().min(1),
  }),
});
