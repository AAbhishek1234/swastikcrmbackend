/**
 * Eye-care defaults for Swastik Health Tech. They seed Settings on a fresh database
 * (and through scripts/applyEyeCarePreset.js on an existing one); admins can edit them in Settings.
 */

// Disease category → procedures / diagnoses offered under it ("Name of the disease" on the lead form).
export const DEFAULT_DISEASE_CATALOG = [
  {
    category: 'REFRACTIVE',
    diseases: [
      'CUSTOMISED LASIK SINGLE EYE', 'CUSTOMISED LASIK BOTH EYES',
      'PRK SINGLE EYE', 'PRK BOTH EYES',
      'TOUCHLESS / TRANS PRK SINGLE EYE', 'TOUCHLESS / TRANS PRK BOTH EYES',
      'FEMTO LASIK SINGLE EYE', 'FEMTO LASIK BOTH EYES',
      'SMILE SINGLE EYE', 'SMILE BOTH EYES',
      'CONTOURA VISION SINGLE EYE', 'CONTOURA VISION BOTH EYES',
      'ICL BIOTECH NON TORIC', 'ICL BIOTECH TORIC', 'ICL STAAR NON TORIC', 'ICL STAAR TORIC',
    ],
  },
  {
    category: 'CATARACT',
    diseases: [
      'PHACO - MONOFOCAL IOL', 'PHACO - TORIC IOL', 'PHACO - MULTIFOCAL IOL', 'PHACO - TRIFOCAL IOL',
      'PHACO - EDOF IOL', 'ROBOTIC / FEMTO CATARACT (FLACS)', 'MICS CATARACT SURGERY', 'SICS CATARACT SURGERY',
    ],
  },
  {
    category: 'RETINA',
    diseases: [
      'INTRAVITREAL INJECTION (ANTI-VEGF)', 'VITRECTOMY', 'RETINAL DETACHMENT SURGERY', 'RETINAL LASER (PRP)',
      'DIABETIC RETINOPATHY', 'MACULAR HOLE SURGERY', 'ARMD TREATMENT',
    ],
  },
  {
    category: 'CORNEA',
    diseases: [
      'KERATOCONUS - C3R / CROSS-LINKING', 'CORNEAL TRANSPLANT (KERATOPLASTY)', 'DSEK / DMEK',
      'PTERYGIUM SURGERY', 'CORNEAL ULCER TREATMENT', 'DRY EYE TREATMENT',
    ],
  },
  {
    category: 'GLAUCOMA',
    diseases: [
      'GLAUCOMA EVALUATION', 'MEDICAL MANAGEMENT', 'SLT LASER', 'YAG PI LASER', 'TRABECULECTOMY',
      'GLAUCOMA VALVE / SHUNT SURGERY', 'MIGS',
    ],
  },
  {
    category: 'OCULOPLASTY',
    diseases: [
      'PTOSIS CORRECTION', 'BLEPHAROPLASTY', 'DCR SURGERY', 'EYELID TUMOUR SURGERY', 'ORBITAL SURGERY', 'ARTIFICIAL / PROSTHETIC EYE',
    ],
  },
  {
    category: 'PAEDIATRIC & SQUINT',
    diseases: ['SQUINT SURGERY', 'PAEDIATRIC EYE CHECK-UP', 'AMBLYOPIA (LAZY EYE) TREATMENT'],
  },
  {
    category: 'GENERAL EYE CARE',
    diseases: ['COMPREHENSIVE EYE EXAMINATION', 'SPECTACLES / CONTACT LENS', 'PREVENTIVE EYE CARE'],
  },
];

// "Select Service" options on swastikhealthtech.com → disease category, so website leads arrive pre-sorted.
export const SERVICE_TO_CATEGORY = {
  'eye examination': 'GENERAL EYE CARE',
  'comprehensive eye care': 'GENERAL EYE CARE',
  'preventive eye care': 'GENERAL EYE CARE',
  'eye surgery consultation': '',
  'lasik treatment': 'REFRACTIVE',
  lasik: 'REFRACTIVE',
  'icl eye surgery': 'REFRACTIVE',
  'icl eye surgery treatment': 'REFRACTIVE',
  'cataract treatment': 'CATARACT',
  'retina treatment': 'RETINA',
  'glaucoma treatment': 'GLAUCOMA',
};

// Keyword fallback so free-text answers ("lasik", "motiyabind", "ICL surgery") still land in a category.
const CATEGORY_KEYWORDS = [
  [/lasik|smile|prk|icl|contoura|refractive|specs removal|chashma/i, 'REFRACTIVE'],
  [/cataract|motiya|phaco|iol/i, 'CATARACT'],
  [/retina|diabetic|vitrect|macula/i, 'RETINA'],
  [/glaucoma|kala\s*motiya/i, 'GLAUCOMA'],
  [/cornea|keratoconus|c3r|transplant/i, 'CORNEA'],
  [/oculoplast|ptosis|eyelid/i, 'OCULOPLASTY'],
  [/squint|paediatric|pediatric|child/i, 'PAEDIATRIC & SQUINT'],
  [/examination|check|comprehensive|preventive/i, 'GENERAL EYE CARE'],
];

export const categoryForService = (service) => {
  const text = String(service || '').trim();
  if (!text) return '';
  const exact = SERVICE_TO_CATEGORY[text.toLowerCase()];
  if (exact !== undefined) return exact;
  // 'kala motiya' (glaucoma) must be checked before 'motiya' (cataract).
  if (/kala\s*motiya/i.test(text)) return 'GLAUCOMA';
  return CATEGORY_KEYWORDS.find(([re]) => re.test(text))?.[1] || '';
};

export const DEFAULT_SERVICES = [
  'Eye Examination', 'LASIK Treatment', 'Cataract Treatment', 'Retina Treatment', 'Glaucoma Treatment',
  'ICL Eye Surgery', 'Comprehensive Eye Care', 'Eye Surgery Consultation', 'Preventive Eye Care',
];

export const DEFAULT_APPOINTMENT_TYPES = [
  'Free Consultation', 'OPD Consultation', 'Tele-consultation', 'Second Opinion', 'Surgery Counselling', 'Post-op Follow-up',
];

// Asked when a lead first leaves "New" (see updateLeadStatus).
export const DEFAULT_PAYMENT_MODES = ['Insurance', 'EMI', 'Cash'];

export const GENDERS = ['Male', 'Female', 'Other'];

// Patient journey: enquiry → OPD (consultation) → IPD (surgery / admission) → closed.
export const DEFAULT_STAGES = [
  { name: 'New', color: '#3B82F6', category: 'open' },
  { name: 'DNP', color: '#F59E0B', category: 'open' }, // did not pick up
  { name: 'Follow Up', color: '#EC4899', category: 'open' },
  { name: 'Interested', color: '#8B5CF6', category: 'open' },
  { name: 'OPD Schedule', color: '#06B6D4', category: 'open' },
  { name: 'OPD Done', color: '#0EA5E9', category: 'open' },
  { name: 'IPD Schedule', color: '#14B8A6', category: 'open' },
  { name: 'IPD Done', color: '#22C55E', category: 'open' },
  { name: 'Closed Won', color: '#10B981', category: 'won' },
  { name: 'Closed Lost', color: '#F43F5E', category: 'lost' },
  { name: "Didn't Enquire", color: '#A1A1AA', category: 'lost' },
  { name: 'Invalid Number', color: '#EF4444', category: 'lost' },
];

// Stages of the earlier eye-care journey → the current one (scripts/migrateJourneyStages.js).
export const OLD_STAGE_MAP = {
  'Appointment Booked': 'OPD Schedule',
  'Consultation Done': 'OPD Done',
  'Surgery Scheduled': 'IPD Schedule',
  'Not Interested': 'Closed Lost',
  Lost: 'Closed Lost',
};

// Earlier payment modes → Insurance / EMI / Cash. "N/A" is cleared so it is asked again; other values are left as they are.
export const OLD_PAYMENT_MAP = {
  'Cash / Self-pay': 'Cash',
  'Insurance - Cashless': 'Insurance',
  'Insurance - Reimbursement': 'Insurance',
  'No-cost EMI': 'EMI',
};

export const DEFAULT_SOURCES = ['Meta Ads', 'Website', 'Walk-in', 'Referral'];

export const DEFAULT_TAGS = ['Insurance', 'EMI', 'Senior Citizen', 'Urgent', 'Both Eyes', 'Second Opinion'];

export const DEFAULT_LOST_REASONS = [
  'Cost too high', 'Treated at another hospital', 'Not medically eligible', 'Insurance not approved',
  'Not reachable', 'Postponed / not now', 'Just enquiring',
];
