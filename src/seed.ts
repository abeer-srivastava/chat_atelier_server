import { DataSource } from 'typeorm';
import { Tenant } from './entities/tenant.entity';
import { Session } from './entities/session.entity';
import { Message } from './entities/message.entity';
import { Faq } from './entities/faq.entity';
import * as crypto from 'crypto';
import 'dotenv/config';

async function seed() {
  const dataSource = new DataSource({
    type: 'postgres',
    host: process.env.DATABASE_HOST || 'localhost',
    port: parseInt(process.env.DATABASE_PORT || '5432', 10),
    username: process.env.DATABASE_USER || 'chatbot',
    password: process.env.DATABASE_PASSWORD || 'chatbot',
    database: process.env.DATABASE_NAME || 'chatbot',
    entities: [Tenant, Session, Message, Faq],
    synchronize: true,
  });

  await dataSource.initialize();
  console.log('✅ Database connected');

  const tenantRepo = dataSource.getRepository(Tenant);
  const faqRepo = dataSource.getRepository(Faq);

  // Create default tenant
  const apiKey = 'ck_demo_' + crypto.randomBytes(16).toString('hex');
  const apiKeyHash = crypto.createHash('sha256').update(apiKey).digest('hex');

  let tenant = await tenantRepo.findOne({ where: { name: 'Demo Enterprise' } });
  if (!tenant) {
    tenant = tenantRepo.create({
      name: 'Demo Enterprise',
      apiKeyHash,
      config: {
        theme: {
          primaryColor: '#6366f1',
          fontFamily: 'Inter',
          widgetPosition: 'bottom-right',
        },
        welcomeMessage: 'Hello! 👋 How can I help you today?',
        features: {
          csatEnabled: true,
          escalationEnabled: true,
          fileAttachments: false,
        },
        allowedOrigins: ['http://localhost:5173', 'http://localhost:3000'],
      },
      faqThreshold: 0.65,
    });
    tenant = await tenantRepo.save(tenant);
    console.log(`\n🏢 Tenant created: ${tenant.name}`);
    console.log(`   Tenant ID: ${tenant.id}`);
    console.log(`   API Key:   ${apiKey}`);
    console.log(`   (Save this API key — it won't be shown again)\n`);
  } else {
    console.log(`\n🏢 Tenant already exists: ${tenant.name} (${tenant.id})\n`);
  }

  // Create sample FAQs
  const faqs = [
    {
      question: 'How do I reset my password?',
      answer: '## Password Reset\n\nYou can reset your password by following these steps:\n\n1. Go to the **Login** page\n2. Click **"Forgot Password"**\n3. Enter your registered email address\n4. Check your email for a reset link\n5. Click the link and create a new password\n\n> **Note:** The reset link expires after 24 hours. If it has expired, please request a new one.',
      keywords: ['password', 'reset', 'forgot', 'login', 'access', 'locked out', 'cant login'],
      category: 'account',
    },
    {
      question: 'What payment methods do you accept?',
      answer: '## Payment Methods\n\nWe accept the following payment methods:\n\n- 💳 **Credit/Debit Cards**: Visa, Mastercard, American Express\n- 🏦 **Bank Transfer**: ACH (US), SEPA (EU), Wire Transfer\n- 📱 **Digital Wallets**: PayPal, Apple Pay, Google Pay\n- 🧾 **Invoice**: Available for Enterprise plans (Net 30 terms)\n\nAll transactions are secured with **256-bit SSL encryption**.',
      keywords: ['payment', 'pay', 'credit card', 'billing', 'invoice', 'paypal', 'bank transfer'],
      category: 'billing',
    },
    {
      question: 'How do I cancel my subscription?',
      answer: '## Subscription Cancellation\n\nTo cancel your subscription:\n\n1. Navigate to **Settings → Billing**\n2. Click **"Manage Subscription"**\n3. Select **"Cancel Subscription"**\n4. Choose your reason (optional)\n5. Confirm cancellation\n\n**Important:**\n- Your access continues until the end of the current billing period\n- No partial refunds for the current period\n- You can reactivate anytime within 30 days without losing data',
      keywords: ['cancel', 'subscription', 'unsubscribe', 'stop', 'end plan', 'terminate'],
      category: 'billing',
    },
    {
      question: 'What are your business hours?',
      answer: '## Business Hours\n\n| Channel | Hours | Timezone |\n|---------|-------|----------|\n| 💬 Live Chat | 24/7 | - |\n| 📞 Phone | Mon-Fri 9AM-6PM | EST |\n| 📧 Email | 24/7 (response within 4h) | - |\n\n**Holiday Schedule:** Reduced support on US federal holidays.\n\nFor urgent issues outside business hours, please use our **AI chatbot** or email **urgent@support.com**.',
      keywords: ['hours', 'business hours', 'working hours', 'open', 'available', 'support hours', 'when'],
      category: 'general',
    },
    {
      question: 'How do I contact support?',
      answer: '## Contact Support\n\nYou can reach our support team through multiple channels:\n\n- 💬 **Live Chat**: Click the chat widget (you\'re using it now!)\n- 📧 **Email**: support@enterprise.com\n- 📞 **Phone**: 1-800-SUPPORT (Mon-Fri 9AM-6PM EST)\n- 🎫 **Ticket**: Submit at support.enterprise.com/tickets\n\n**Average Response Times:**\n- Chat: < 30 seconds\n- Email: < 4 hours\n- Phone: < 2 minutes\n- Ticket: < 24 hours',
      keywords: ['contact', 'support', 'help', 'reach', 'phone', 'email', 'ticket'],
      category: 'general',
    },
    {
      question: 'What is your refund policy?',
      answer: '## Refund Policy\n\nWe offer a **30-day money-back guarantee** for all new subscriptions.\n\n**Eligibility:**\n- ✅ Within 30 days of initial purchase\n- ✅ Annual plans (prorated after 30 days)\n- ❌ Add-on features or one-time purchases\n\n**Process:**\n1. Contact support with your account email\n2. Refund processed within 5-7 business days\n3. Credited to original payment method\n\n> Refunds for annual plans after 30 days are prorated based on remaining months.',
      keywords: ['refund', 'money back', 'return', 'reimburse', 'charge', 'charged', 'overcharged'],
      category: 'billing',
    },
    {
      question: 'How do I update my billing information?',
      answer: '## Update Billing Information\n\nTo update your payment details:\n\n1. Go to **Settings → Billing → Payment Methods**\n2. Click **"Update"** next to your current payment method\n3. Enter new card/bank details\n4. Click **"Save Changes"**\n\n**You can also:**\n- Add multiple payment methods\n- Set a default payment method\n- Download past invoices from **Billing History**\n\n⚠️ Changes take effect on the next billing cycle.',
      keywords: ['billing', 'update', 'card', 'payment method', 'change card', 'new card', 'billing info'],
      category: 'billing',
    },
    {
      question: 'Why is my account locked?',
      answer: '## Account Locked\n\nYour account may be locked for several reasons:\n\n- 🔒 **Too many failed login attempts** (5+ in 15 minutes)\n- ⚠️ **Suspicious activity detected**\n- 💳 **Payment failure** (after 3 retry attempts)\n- 🚫 **Terms of Service violation**\n\n**To unlock your account:**\n1. Wait 30 minutes (auto-unlock for login failures)\n2. Use the **"Forgot Password"** flow\n3. Contact support if the issue persists\n\nIf you believe this is an error, please contact us immediately.',
      keywords: ['locked', 'account locked', 'blocked', 'suspended', 'disabled', 'cant access', 'frozen'],
      category: 'account',
    },
    {
      question: 'How do I export my data?',
      answer: '## Data Export\n\nYou can export your data at any time:\n\n1. Go to **Settings → Data & Privacy**\n2. Click **"Export My Data"**\n3. Choose format: **CSV**, **JSON**, or **PDF**\n4. Select data types (accounts, transactions, reports)\n5. Click **"Generate Export"**\n\n**Export includes:**\n- Account information\n- Transaction history\n- Usage analytics\n- Custom reports\n\n📥 You\'ll receive a download link via email within 24 hours.',
      keywords: ['export', 'data', 'download', 'backup', 'my data', 'extract', 'gdpr'],
      category: 'technical',
    },
    {
      question: 'What integrations do you support?',
      answer: '## Integrations\n\nWe support 50+ integrations across categories:\n\n**CRM:** Salesforce, HubSpot, Pipedrive\n**Communication:** Slack, Microsoft Teams, Discord\n**Productivity:** Jira, Asana, Trello, Notion\n**Analytics:** Google Analytics, Mixpanel, Amplitude\n**Payment:** Stripe, PayPal, Square\n**Cloud:** AWS, GCP, Azure\n\n**Custom Integrations:**\n- REST API available on all plans\n- Webhook support for real-time events\n- OAuth 2.0 authentication\n\n📚 See our [Integration Docs](https://docs.enterprise.com/integrations) for setup guides.',
      keywords: ['integration', 'integrations', 'connect', 'api', 'webhook', 'slack', 'salesforce', 'third party'],
      category: 'technical',
    },
  ];

  let createdCount = 0;
  for (const faqData of faqs) {
    const exists = await faqRepo.findOne({
      where: { tenantId: tenant.id, question: faqData.question },
    });
    if (!exists) {
      const faq = faqRepo.create({
        ...faqData,
        tenantId: tenant.id,
        active: true,
      });
      await faqRepo.save(faq);
      createdCount++;
    }
  }

  console.log(`📋 Created ${createdCount} FAQ entries (${faqs.length - createdCount} already existed)`);
  console.log('\n✨ Seed complete!\n');
  console.log('────────────────────────────────────');
  console.log('  Use these values in your frontend:');
  console.log(`  TENANT_ID: ${tenant.id}`);
  console.log(`  API_KEY:   ${apiKey}`);
  console.log('────────────────────────────────────\n');

  await dataSource.destroy();
}

seed().catch((err) => {
  console.error('❌ Seed failed:', err);
  process.exit(1);
});
