# GreenAPI Documentation Reference (Local Copy)

Downloaded: 2026-04-12
Source: https://green-api.com/en/docs/

---

## 1. Getting Started

### Step 1: Install WhatsApp Mobile App
Install WhatsApp or WhatsApp Business on a mobile device.
Alternative: Order Handset hosting service to avoid needing a personal phone.

### Step 2: Register at Console
1. Go to https://console.green-api.com
2. Enter email, select country, accept agreement
3. Verify via email code

### Step 3: Create and Authorize Instance
An instance = a unique gateway for sending/receiving WhatsApp messages.
1. Click "Create an instance" in console
2. Choose payment plan
3. Wait 2 minutes for QR code
4. Open WhatsApp → Linked Devices → Link a device → Scan QR

**Critical: Phone must always be charged and connected to internet.**

### Step 4: Get Access Parameters
From console, get:
- `apiUrl` — API host link
- `mediaUrl` — API host for files
- `idInstance` — Instance unique number
- `apiTokenInstance` — Access key

### Step 5: Configure Incoming Data
Two technologies for receiving messages:
- **HTTP API polling** (ReceiveNotification) — simpler, pull-based
- **Webhook Endpoint** — push-based, faster, requires public URL

---

## 2. Chat ID Format

### Personal chat
Format: `{phone}@c.us`
Example: `79876543210@c.us` (country code + number, no spaces/dashes)

### Group chat
Format: `XXXXXXXXXX-XXXXXXXXXX@g.us` or `XXXXXXXXXXXXXXXXX@g.us`
Example: `79876543210-1581234048@g.us`
Group IDs are auto-generated — don't create manually.

### LID format
Special WhatsApp identifier: `120650379300963@lid`

---

## 3. SendMessage API

### Endpoint
```
POST {{apiUrl}}/waInstance{{idInstance}}/sendMessage/{{apiTokenInstance}}
```

### Request Body
```json
{
  "chatId": "79876543210@c.us",
  "message": "Hello!"
}
```

### Parameters
| Parameter | Type | Required | Description |
|-----------|------|----------|-------------|
| `chatId` | string | Yes | Chat ID (see format above) |
| `message` | string | Yes | Text, max 20,000 chars, UTF-8 |
| `quotedMessageId` | string | No | ID of message to quote |
| `linkPreview` | boolean | No | Enable link preview (default: true) |
| `typingTime` | integer | No | Show typing indicator (1000-20000 ms) |

### Response
```json
{
  "idMessage": "3EB0C767D097B7C7C030"
}
```

### Errors
- 400: Validation error / message > 20,000 chars
- 500: JSON payload > 100KB

### Node.js Example
```javascript
const response = await fetch(
  `${apiUrl}/waInstance${idInstance}/sendMessage/${apiTokenInstance}`,
  {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      chatId: '79876543210@c.us',
      message: 'Hello from bot!'
    })
  }
);
const data = await response.json();
// data.idMessage = sent message ID
```

---

## 4. Webhook Endpoint Technology (Receiving Messages — Push)

### How it works
GREEN-API POSTs webhooks to your server URL. Delivery attempts at 1-minute intervals, ~50 notifications/sec throughput, 24-hour guarantee.

### Configuration via SetSettings
```json
{
  "webhookUrl": "https://your-server.com/api/greenapi/webhook",
  "webhookUrlToken": "your-secret-token",
  "incomingWebhook": "yes",
  "outgoingWebhook": "yes",
  "stateWebhook": "yes"
}
```

### Authentication
If `webhookUrlToken` is set, GREEN-API includes `Authorization: Bearer <token>` header.

### Whitelisted IPs (for firewall)
```
46.101.109.139  51.250.12.167   51.250.84.44   51.250.95.149
89.169.137.216  158.160.49.84   165.22.93.202  167.172.162.71
104.248.252.93  158.160.139.176 64.226.111.11  207.154.255.195
```

---

## 5. ReceiveNotification API (Receiving Messages — Poll)

### Endpoint
```
GET {{apiUrl}}/waInstance{{idInstance}}/receiveNotification/{{apiTokenInstance}}?receiveTimeout=5
```

### Parameters
| Parameter | Type | Default | Description |
|-----------|------|---------|-------------|
| `receiveTimeout` | integer | 5 | Wait timeout: 5-60 seconds |

### Response
```json
{
  "receiptId": 1234567,
  "body": {
    "typeWebhook": "incomingMessageReceived",
    "instanceData": { "idInstance": 7103000000 },
    "timestamp": 1588091580,
    "idMessage": "F7AEC1B7086ECDC7E6E45923F5EDB825",
    "senderData": {
      "chatId": "79001234567@c.us",
      "sender": "79001234567@c.us",
      "senderName": "John"
    },
    "messageData": {
      "typeMessage": "textMessage",
      "textMessageData": {
        "textMessage": "Hello!"
      }
    }
  }
}
```

### Workflow
1. Call ReceiveNotification → get notification + receiptId
2. Process the message
3. Call DeleteNotification with receiptId to remove from queue
4. Repeat

### DeleteNotification
```
DELETE {{apiUrl}}/waInstance{{idInstance}}/deleteNotification/{{apiTokenInstance}}/{{receiptId}}
```

---

## 6. Incoming Text Message Webhook Format

### typeWebhook = `incomingMessageReceived`

```json
{
  "typeWebhook": "incomingMessageReceived",
  "instanceData": {
    "idInstance": 7103000000,
    "wid": "79876543210@c.us",
    "typeInstance": "whatsapp"
  },
  "timestamp": 1588091580,
  "idMessage": "F7AEC1B7086ECDC7E6E45923F5EDB825",
  "senderData": {
    "chatId": "79001234567@c.us",
    "sender": "79001234567@c.us",
    "chatName": "John",
    "senderName": "John",
    "senderContactName": "John Doe"
  },
  "messageData": {
    "typeMessage": "textMessage",
    "textMessageData": {
      "textMessage": "Customer message here"
    }
  }
}
```

### Key fields for bot
- `senderData.chatId` — use as conversation identifier
- `senderData.senderName` — customer display name
- `messageData.textMessageData.textMessage` — the actual message text
- `idMessage` — unique message ID (for quoting)

---

## 7. Outgoing Message Status Webhook

### typeWebhook = `outgoingMessageStatus`

### Status values
| Status | Meaning |
|--------|---------|
| `sent` | Delivered to WhatsApp servers |
| `delivered` | Reached recipient's device |
| `read` | Recipient viewed the message |
| `failed` | Error during transmission |
| `noAccount` | Recipient has no WhatsApp |
| `notInGroup` | Sender not in group |

---

## 8. SetSettings API

### Endpoint
```
POST {{apiUrl}}/waInstance{{idInstance}}/setSettings/{{apiTokenInstance}}
```

### Key Parameters
| Parameter | Type | Description |
|-----------|------|-------------|
| `webhookUrl` | string | Webhook endpoint URL |
| `webhookUrlToken` | string | Auth token for webhook |
| `delaySendMessagesMilliseconds` | integer | Delay between messages (500-600000 ms) |
| `markIncomingMessagesReaded` | string | Auto-read incoming ("yes"/"no") |
| `markIncomingMessagesReadedOnReply` | string | Read on reply ("yes"/"no") |
| `outgoingWebhook` | string | Outgoing status notifications |
| `outgoingMessageWebhook` | string | Phone-sent message notifications |
| `outgoingAPIMessageWebhook` | string | API-sent message notifications |
| `incomingWebhook` | string | Incoming message notifications |
| `stateWebhook` | string | Auth state change notifications |
| `keepOnlineStatus` | string | Maintain online status |
| `incomingCallWebhook` | string | Incoming call notifications |

### Response
```json
{ "saveSettings": true }
```

**Note: Instance reboots after SetSettings. Settings apply within 5 minutes.**

---

## 9. Documentation Map (All Pages)

### Core API
- Before you start: /en/docs/before-start/
- Chat ID format: /en/docs/api/chat-id/
- Send messages delay: /en/docs/api/send-messages-delay/
- Common errors: /en/docs/api/common-errors/
- Rate limiter: /en/docs/api/ratelimiter/

### Account
- GetSettings: /en/docs/api/account/GetSettings/
- SetSettings: /en/docs/api/account/SetSettings/
- GetStateInstance: /en/docs/api/account/GetStateInstance/
- Reboot: /en/docs/api/account/Reboot/
- Logout: /en/docs/api/account/Logout/
- QR: /en/docs/api/account/QR/

### Sending
- SendMessage: /en/docs/api/sending/SendMessage/
- SendFileByUrl: /en/docs/api/sending/SendFileByUrl/
- SendFileByUpload: /en/docs/api/sending/SendFileByUpload/
- SendLocation: /en/docs/api/sending/SendLocation/
- SendContact: /en/docs/api/sending/SendContact/

### Receiving
- Webhook Endpoint: /en/docs/api/receiving/technology-webhook-endpoint/
- ReceiveNotification (polling): /en/docs/api/receiving/technology-http-api/ReceiveNotification/
- DeleteNotification: /en/docs/api/receiving/technology-http-api/DeleteNotification/
- Incoming text: /en/docs/api/receiving/notifications-format/incoming-message/TextMessage/
- Outgoing status: /en/docs/api/receiving/notifications-format/outgoing-message/OutgoingMessageStatus/

### Service
- CheckWhatsapp: /en/docs/api/service/CheckWhatsapp/
- GetContacts: /en/docs/api/service/GetContacts/
- ReadChat: /en/docs/api/marks/ReadChat/
- EditMessage: /en/docs/api/service/EditMessage/
- DeleteMessage: /en/docs/api/service/DeleteMessage/

### SDK & Chatbots
- SDK overview: /en/docs/sdk/
- Chatbot demos: /en/docs/chatbots/demo/
- GPT integration: /en/docs/gpt/

### Recommendations
- Working with webhooks: /en/docs/api/recommendations/working-with-incomming-webhooks/
- Instance status tracking: /en/docs/api/recommendations/instance-status-tracking/
- Number warming: /en/docs/faq/warming-up-whatsapp-number/
- Protect from ban: /en/docs/faq/how-to-protect-number-from-ban/
