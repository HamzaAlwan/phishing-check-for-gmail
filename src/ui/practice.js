import { analyzeMessage } from "../detection/analyze.js";

export const PRACTICE_CASES = [
  {
    name: "Plain note",
    snapshot: {
      sender: { name: "Jamie Lee", address: "jamie@personal.example" },
      links: [],
      text: "See you tomorrow.",
      attachments: [],
    },
  },
  {
    name: "Mismatched link",
    snapshot: {
      sender: { name: "Shop", address: "desk@shop.example" },
      links: [{ text: "shop.example", href: "https://different.example/guide" }],
      text: "The notes are ready.",
      attachments: [],
    },
  },
  {
    name: "Urgency and password request",
    snapshot: {
      sender: { name: "Billing", address: "billing@shop.example" },
      links: [],
      text: "Act within 24 hours. Please confirm your password.",
      attachments: [],
    },
  },
  {
    name: "Password request and sign-in link",
    snapshot: {
      sender: { name: "IT Helpdesk", address: "helpdesk@corp-mail.example" },
      links: [{ text: "Sign in", href: "https://mailbox-renew.example/login" }],
      text: "Your account will be suspended within 24 hours. Please confirm your password.",
      attachments: [],
    },
  },
];

export function runPractice(sensitivity = "standard") {
  return PRACTICE_CASES.map((item) => ({
    name: item.name,
    snapshot: item.snapshot,
    result: analyzeMessage(item.snapshot, { sensitivity, allowlist: [] }),
  }));
}
