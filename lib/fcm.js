import admin from 'firebase-admin';

class FCMService {
  constructor() {
    this.initialized = false;
    this.dryRun = process.env.FCM_DRY_RUN === 'true';
  }

  initialize() {
    if (this.initialized) return;

    try {
      const projectId = process.env.FIREBASE_PROJECT_ID;
      const privateKey = process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n');
      const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;

      if (!projectId || !privateKey || !clientEmail) {
        console.warn('Firebase credentials not configured, running in dry-run mode');
        this.dryRun = true;
        this.initialized = true;
        return;
      }

      admin.initializeApp({
        credential: admin.credential.cert({
          projectId,
          privateKey,
          clientEmail
        }),
        projectId
      });

      this.initialized = true;
      console.log('Firebase Admin SDK initialized');
    } catch (error) {
      console.error('Failed to initialize Firebase Admin SDK:', error);
      this.dryRun = true;
      this.initialized = true;
    }
  }

  async sendNotification(deviceToken, payload, fallbackToTopic = true) {
    this.initialize();

    const message = {
      notification: payload.notification,
      data: payload.data || {},
    };

    if (this.dryRun) {
      console.log('FCM DRY RUN - Would send notification:', {
        to: deviceToken || 'topic:orders',
        message
      });
      return { success: true, dryRun: true };
    }

    try {
      let result;
      
      if (deviceToken) {
        // Send to specific device
        message.token = deviceToken;
        result = await admin.messaging().send(message);
        console.log('FCM notification sent to device:', result);
      } else if (fallbackToTopic) {
        // Fallback to topic
        message.topic = 'orders';
        result = await admin.messaging().send(message);
        console.log('FCM notification sent to topic:', result);
      } else {
        throw new Error('No device token and topic fallback disabled');
      }

      return { success: true, messageId: result };
    } catch (error) {
      console.error('FCM send error:', error);
      throw error;
    }
  }

  async sendOrderNotification(userId, orderId, deviceToken = null) {
    const payload = {
      notification: {
        title: 'New Order',
        body: `Order ${orderId} placed by ${userId}`
      },
      data: {
        type: 'order.created',
        orderId,
        userId
      }
    };

    return await this.sendNotification(deviceToken, payload);
  }
}

// Singleton instance
let fcmInstance = null;

export function getFCMService() {
  if (!fcmInstance) {
    fcmInstance = new FCMService();
  }
  return fcmInstance;
}

export default FCMService;