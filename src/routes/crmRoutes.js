import express from 'express';
import validate from '../middlewares/validate.js';
import { protect, requireRole } from '../middlewares/auth.js';
import * as A from '../controllers/activityController.js';
import * as T from '../controllers/taskController.js';
import * as U from '../controllers/userController.js';
import * as ST from '../controllers/settingsController.js';
import * as R from '../controllers/reportController.js';
import * as S from './schemas.js';
import { z } from 'zod';

const idOnly = z.object({ params: S.idParams });

// ── Activities / calls ──
export const activityRouter = express.Router();
activityRouter.use(protect);
activityRouter.get('/calls', A.listCalls);
activityRouter.post('/calls/sync', validate(S.callSyncSchema), A.syncCallLogs);
activityRouter.delete('/:activityId', A.deleteActivity);

// ── Tasks / follow-ups ──
export const taskRouter = express.Router();
taskRouter.use(protect);
taskRouter.get('/', T.listTasks);
taskRouter.post('/', validate(S.taskCreateSchema), T.createTask);
taskRouter.patch('/:id', validate(S.taskUpdateSchema), T.updateTask);
taskRouter.post('/:id/complete', validate(S.taskCompleteSchema), T.completeTask);
taskRouter.delete('/:id', requireRole('admin'), validate(idOnly), T.deleteTask);

// ── Team ──
export const userRouter = express.Router();
userRouter.use(protect);
userRouter.get('/', U.listUsers);
userRouter.patch('/me', validate(S.profileSchema), U.updateProfile);
userRouter.post('/', requireRole('admin'), validate(S.userCreateSchema), U.createUser);
userRouter.patch('/:id', requireRole('admin'), validate(S.userUpdateSchema), U.updateUser);

// ── Settings & templates ──
export const settingsRouter = express.Router();
settingsRouter.use(protect);
settingsRouter.get('/', ST.getSettings);
settingsRouter.put('/', requireRole('admin'), validate(S.settingsSchema), ST.updateSettings);
settingsRouter.get('/my-ip', requireRole('admin'), ST.getMyIp);
settingsRouter.put('/office-network', requireRole('admin'), validate(S.officeNetworkSchema), ST.updateOfficeNetwork);
settingsRouter.get('/templates', ST.listTemplates);
settingsRouter.post('/templates', requireRole('admin'), validate(S.templateSchema), ST.createTemplate);
settingsRouter.put('/templates/:id', requireRole('admin'), validate(S.templateSchema.extend({ params: S.idParams })), ST.updateTemplate);
settingsRouter.delete('/templates/:id', requireRole('admin'), validate(idOnly), ST.deleteTemplate);

// ── Reports ──
export const reportRouter = express.Router();
reportRouter.use(protect);
reportRouter.get('/overview', R.getOverview);
reportRouter.get('/team', requireRole('admin'), R.getTeamPerformance);
reportRouter.get('/notifications', R.getNotifications);
reportRouter.get('/notifications/stream', R.streamNotifications);
