/**
 * Self-help guide shown at the start of the live chat (before a ticket is
 * created). Edit the wording here. If a tip doesn't help, the member is handed
 * to Customer Service and the topic is saved on the ticket.
 */

export const BOT_NAME = "MMinfotech App Support";

/** Address the app sends OTP emails from. Put the real address here, e.g. "do-not-reply@yourdomain.com". */
const OTP_SENDER = "our no-reply email address";

export const BOT_GREETING = [
  "Hello! 👋 Welcome to MMinfotech App Support.",
  "I can assist with common app-related issues. Please select the issue you are experiencing:",
];

export type BotTopic = {
  id: string;
  /** button label and ticket topic */
  label: string;
  intro?: string;
  tips?: string[];
};

export const BOT_TOPICS: BotTopic[] = [
  {
    id: "otp",
    label: "OTP Issue",
    intro: "If you are unable to receive an OTP, please check the following:",
    tips: [
      "Ensure the email address registered to your MMinfotech account is entered correctly.",
      "Verify that your device has a stable internet connection.",
      `Check your Inbox, Spam, Junk, or Promotions folders for emails from ${OTP_SENDER}.`,
      `Ensure emails from ${OTP_SENDER} are not blocked by your email provider or mailbox settings.`,
      "Wait 1–2 minutes before requesting a new OTP and avoid making multiple requests within a short period.",
    ],
  },
  {
    id: "receipt",
    label: "Receipt Upload Issue",
    intro: "If you are unable to upload a receipt, please try the following:",
    tips: [
      "Ensure the receipt image is in a supported format (e.g. JPG, JPEG, or PNG).",
      "Check that the receipt image is clear, complete, and readable.",
      "Ensure you have a stable internet connection during the upload process.",
      "Verify that the MMinfotech app has permission to access your device's Camera and Photo Gallery. On Android, go to Settings > Apps > MMinfotech > Permissions. On iPhone, go to Settings > MMinfotech.",
      "Close and reopen the MMinfotech app before attempting the upload again.",
      "Ensure you are using the latest version of the MMinfotech app.",
    ],
  },
  {
    id: "carpark",
    label: "Carpark Dollars Issue",
    intro: "If you are unable to utilise your Carpark Dollars, please check the following:",
    tips: [
      "Activate your Carpark Dollars at least 15 minutes before exiting the car park.",
      "Ensure your device has a stable internet connection.",
      "If you recently deactivated your Carpark Dollars, wait at least 2 minutes before reactivating them.",
      "Check that the IU number and vehicle registration number saved in the MMinfotech app are correct.",
      "Close and reopen the MMinfotech app, then try again.",
      "Ensure you are using the latest version of the MMinfotech app.",
    ],
  },
  { id: "other", label: "Other App Issue" },
];

export const BOT_HELPFUL_QUESTION = "Was this information helpful?";
export const BOT_GLAD = "Great, glad that helped! 😊 Is there anything else I can help you with?";
export const BOT_BYE = "Thank you for contacting MMinfotech App Support. Have a great day! 👋";
export const BOT_HANDOVER_NOT_HELPFUL =
  "Sorry that didn't solve it. Please share a few details below and our Customer Service team will continue with you right here.";
export const BOT_HANDOVER_OTHER =
  "No problem. Please share a few details below and our Customer Service team will continue with you right here.";

export const BOT_TOPIC_LABELS = BOT_TOPICS.map((t) => t.label);
