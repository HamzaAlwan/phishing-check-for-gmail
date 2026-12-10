// Corpus entries anonymised from real mail by `npm run anonymise`. Each was reviewed side by side
// before saving; the original .eml stays in the gitignored mail-samples/ folder. Do not edit entries by hand except
// to correct a missed private detail.
//
// `expect` is the true label. An entry the rules get wrong today says why in `expect.acceptedMiss` or
// `expect.acceptedFalseAlarm`; tests/corpus.test.js checks it still fails, so the note goes once a change fixes it.
// `origin` names the public collection and message each entry came from.
//
// Sources and terms:
// - Phishing: the Nazario phishing corpus by Jose Nazario, https://monkey.org/~jose/phishing/, licensed under
//   Creative Commons Attribution 4.0 International (https://creativecommons.org/licenses/by/4.0/). The entries are
//   adapted: names, the recipient's address and domain, account numbers and codes, and the domains of hijacked or
//   abused sites were replaced, and only the parts the rules read (sender, visible text, links, file names) are kept.
// - Legitimate: the Enron e-mail corpus as distributed by Carnegie Mellon University, https://www.cs.cmu.edu/~enron/
//   (May 2015 release), mail made public by the US Federal Energy Regulatory Commission. Adapted the same way, with
//   employees' names and addresses replaced.
export const realCorpus = [
  {
    "id": "real-own-domain-failed-deliveries",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "recipient.example",
        "address": "support@mail-network.example",
      },
      "links": [
        {
          "text": "recipient@recipient.example",
          "href": "mailto:recipient@recipient.example",
        },
        {
          "text": "Retrieve your mail",
          "href":
            "https://garden-studio.example/.well-known/pki-validation/control_ikb.html?login=recipient%40recipient.example&vcnt=100&pcnt=3&pcnt=3&no_redrct=no_redrct",
        },
      ],
      "text":
        "Dear , recipient@recipient.example\n\nThere are (4) failed emails in your inbox\nVerify your information and get an email instantly sent to your email inbox\nRetrieve your mail\n\nPlease retrieve your email",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
    },
    "note":
      "Fake mailbox notice in the recipient's own domain's name: failed deliveries, link to a page on a compromised site.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2024, message 2; anonymised",
  },
  {
    "id": "real-payment-swift-shtml-attachment",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "Accounting",
        "address": "admin@trade-search.example",
      },
      "links": [],
      "text":
        "Attached is the transfer slip.\n\nPlease confirm receipt of payment.\n\nIf you are unable to view the attached direct deposit stub, please contact us immediately at 123-456-789.\n\nRegards,\n\nMrs PersonC PersonD\n\nCFO (ABCDE).",
      "attachments": ["Remittance_Deposit_Copy.shtml"],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
    },
    "note": "Payment remittance with an .shtml attachment that opens a sign-in page.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2024, message 26; anonymised",
  },
  {
    "id": "real-mailbox-pending-emails",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "SUPPORT CENTER",
        "address": "support@lifecare-pharma.example",
      },
      "links": [
        {
          "text": "Repair now",
          "href": "https://verify-actvity.cfd/gori/Resolve/?email=recipient%40recipient.example",
        },
      ],
      "text":
        "Hello PersonA ,\nYou have pending incoming emails that failed to process and deliver.\nAccess to recipient@recipient.example could be restricted until you validate account.\nRepair now\nNote: Validation of account will allow immediate delivery of pending emails.\nRegards\nrecipient.example support Team",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
    },
    "note": "Mailbox notice: pending incoming mail, validate the account on an attacker's site.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2024, message 51; anonymised",
  },
  {
    "id": "real-wells-fargo-lookalike-letter",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "Wells Faŕgo",
        "address": "elso-us@t-online.de",
      },
      "links": [
        {
          "text": "Wells Fargo logo",
          "href": "https://synergy-online.example/Wlfg24.php?api=",
        },
        {
          "text": "Wellsfago.com/validate",
          "href": "https://synergy-online.example/Wlfg24.php?api=",
        },
        {
          "text": "wellsfargo.com",
          "href": "https://synergy-online.example/Wlfg24.php?api=",
        },
        {
          "text": "Security Center",
          "href": "https://synergy-online.example/Wlfg24.php?api=",
        },
        {
          "text": "Contact Us",
          "href": "https://synergy-online.example/Wlfg24.php?api=",
        },
      ],
      "text":
        "Important account information.\n\nDear customer,\n\nWe have noticed someone have been trying to access your account using wrong login information. Please help us secure your account immediately by using the secure link provided below to authenticate your information's.\n\nWellsfago.com/validate\n\nNote: We added a one-time verification code (OTP) to verify your identity.\n\nWe apologize for this inconvenience as we work to secure your online access.\n\nwellsfargo.com | Security Center | Contact Us\n\nPlease do not reply to this automated email.\n\n1X23X456-456b-47fd-b67c-12X3X4X5X6XX",
      "attachments": [],
      "images": {
        "count": 1,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
    },
    "note":
      "Wells Fargo security notice with an accented look-alike letter in the name; every link goes to one unrelated site.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2024, message 76; anonymised",
  },
  {
    "id": "real-own-domain-new-sign-in-r2",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "recipient.example",
        "address": "admin@union-local11.example",
      },
      "links": [
        {
          "text": "Check Activity",
          "href":
            "https://pub-10ad806ce9b844a7bd5e0a4c7a59e22c.r2.dev/mail2horde-roundcube.html#recipient@recipient.example",
        },
        {
          "text": "myaccount/notifications",
          "href":
            "https://pub-10ad806ce9b844a7bd5e0a4c7a59e22c.r2.dev/mail2horde-roundcube.html#recipient@recipient.example",
        },
      ],
      "text":
        "New device signed-in to:\n\nrecipient@recipient.example\n\nYour account was just signed in to a new device. You're getting this email to make sure it was you.\n\nCheck Activity\n\nYou can also see security activity at\n\nmyaccount/notifications\n\nYou received this email to let you know about important changes for recipient@recipient.example Account and Services.\n\nCopyright ©2&shy;0&shy;2&shy;4&shy;. &shy;A&shy;l&shy;l&shy; &shy;R&shy;i&shy;g&shy;h&shy;t&shy;s&shy; &shy;R&shy;e&shy;s&shy;e&shy;r&shy;v&shy;e&shy;d&shy;.",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
    },
    "note": "New sign-in alert in the recipient's own domain's name, link to a Cloudflare R2 page.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2024, message 101; anonymised",
  },
  {
    "id": "real-wetransfer-ipfs",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "WETRANSFER",
        "address": "info@chadwick-site.example",
      },
      "links": [
        {
          "text": "Download your Docs here",
          "href":
            "https://fleek.ipfs.io/ipfs/Qmb8enmmoQikhsAv8ZcHAGwHp11Tcv3uNPeBdvqD3ZqTRp/tmanguylink.html#recipient@recipient.example",
        },
      ],
      "text":
        "WeTransfer\n\nrecipient@recipient.example\n\nYou have received 4 file via WeTransfer\n\n8 Files, 155 MB in total &middot; Will be deleted on 29 APRIL 1234\n\nDownload your Docs here",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
    },
    "note": "Fake WeTransfer file notice linking to an IPFS gateway page.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2024, message 126; anonymised",
  },
  {
    "id": "real-docusign-relayed-callback",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "Geek<>Squad® Support-Team +1-234-567-8901 via Doc uSign",
        "address": "dse_na4@docusign.net",
      },
      "links": [
        {
          "text": "REVIEW DOCUMENT",
          "href":
            "https://na4.docusign.net/Signing/EmailStart.aspx?a=12X3XX45-eacd-4e02-b12a-123XX4X56789&acct=1X2X34XX-a8ce-4a48-ac8a-X12X3456789X&er=X1X2X345-45cf-479d-a65b-X123XX4X5678",
        },
        {
          "text": "Report this email",
          "href":
            "https://protect.docusign.net/report-abuse?e=XXXXXXXXXX1XXXXX2XXXX34X5XXXXXXXXXX6X-quZmdDsqbkAG_AqDmrfOHHAVbzw9KBey1NqDdVLFYgXI_xgS7pjwsfcNesE-joIIW4obKXY_QJuaG1Kx1FnnOq8jr3SkQ0kkL2tcNXhqyTtWpirN8ytU03WqQhIB3o4rUtaqjOe7n1RS45B8SgLPNSpTjQSTS5H07OcYDiv-6VqTw-PrAt-XXXXXX1XXXXXX234XXXXXXXXXXX-XXXXX12XXXXXXX3X4XXXXXXXXXXXXXXXX5-KVJyoga6NLvrfamkrrvZRAX9XPPrZLwxSI2a_BMLh8HHAoq60GOcyErEboXoJJq_ChK-rcqsAVxjg0Cfx1oD_dWqIC174qiN0mgFI2d2pXwSLJecXaDvobNQGIrWHTxcX-kTirOykBva0IaVBoLtGyiK_dXcWao-Obrz8FpWmaQHq1g_Sxbq6KZ8NAK8j-k&lang=en",
        },
        {
          "text": "Declining to sign",
          "href": "https://support.docusign.com/en/guides/Declining-to-sign-DocuSign-Signer-Guide",
        },
        {
          "text": "Managing notifications",
          "href": "https://support.docusign.com/en/articles/How-do-I-manage-my-email-notifications",
        },
        {
          "text": "How to Sign a Document",
          "href":
            "https://support.docusign.com/s/articles/How-do-I-sign-a-DocuSign-document-Basic-Signing?language=en_US&utm_campaign=GBL_XX_DBU_UPS_1234_SignNotificationEmailFooter&utm_medium=product&utm_source=postsend",
        },
        {
          "text": "Docusign Support Center",
          "href": "https://support.docusign.com/",
        },
        {
          "text": "Docusign Community",
          "href": "https://community.docusign.com/signing-7",
        },
        {
          "text": "Download the DocuSign App",
          "href":
            "https://www.docusign.com/features-and-benefits/mobile?utm_campaign=GBL_XX_DBU_UPS_1234_SignNotificationEmailFooter&utm_medium=product&utm_source=postsend",
        },
      ],
      "text":
        "Geek Squad® Support-Team +1-234-567-8901 sent you a document to review and sign.\n\nREVIEW DOCUMENT\n\nGeek Squad® Support-Team +1-234-567-8901\nsomeone@gmx.com\n\nDear Customer,\n\nYour invoice-XX123456789012 for 359.99 is attached. Please remit payment at your earliest convenience.\n\nInvoice Here : https://app.invoicesimple.com/v/DDyDZ6hzDM\n\nCustomer Service for the USA & Canada +1 234 567 8901\n\nThank you for your business - we appreciate it very much.\n\nYou have 24 hours to cancel your membership and get a full refund if you decide you should not have made this purchase. Kindly contact us at +1 234 567 8901\n\nSincerely,\nBest-Buy®-Solution\n+1 234 567 8901\n\nDo Not Share This Email\nThis email contains a secure link to DocuSign. Please do not share this email, link, or access code with others.\n\nAlternate Signing Method\nVisit DocuSign.com, click 'Access Documents', and enter the security code:\n12X3XX45XXXX6X78X90X123XX4X567890\nAbout DocuSign\nSign documents electronically in just minutes. It's safe, secure, and legally binding. Whether you're in an office, at home, on-the-go -- or even across the globe -- DocuSign provides a professional trusted solution for Digital Transaction Management™.\nQuestions about the Document?\nIf you need to modify the document or have questions about the details in the document, please reach out to the sender by emailing them directly.\n\nStop receiving this email\nReport this email or read more about Declining to sign and Managing notifications .\n\nIf you have trouble signing, visit \" How to Sign a Document \" on our Docusign Support Center , or browse our Docusign Community for more information.\n\nDownload the DocuSign App\nThis message was sent to you by Geek Squad® Support-Team +1-234-567-8901 who is using the DocuSign Electronic Signature Service. If you would rather not receive email from this sender you may contact the sender with your request.\n\nSquad® Support-Team +1-234-567-8901 sent you a document to review and sign.\"/>",
      "attachments": [],
      "images": {
        "count": 1,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
      "acceptedMiss":
        "Relayed by genuine DocuSign: the fake invoice with phone numbers in the sender name and text does not match the callback wording.",
    },
    "note":
      "Callback scam relayed by genuine DocuSign: a fake Geek Squad invoice with a phone number in the sender name and text.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2024, message 151; anonymised",
  },
  {
    "id": "real-metamask-suspended-r2",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "MetaMask",
        "address": "chief@beans4coffee.co.uk.coffee-roasters.example",
      },
      "links": [
        {
          "text": "https://pub-485c938c1a1b43b2bbc5b99155f2de68.r2.dev/giudnfud.html",
          "href": "https://pub-485c938c1a1b43b2bbc5b99155f2de68.r2.dev/giudnfud.html",
        },
        {
          "text": "https://pub-b8bbbd543997401cb01de602d69d75ee.r2.dev/ghesne.html",
          "href": "https://pub-b8bbbd543997401cb01de602d69d75ee.r2.dev/ghesne.html",
        },
      ],
      "text":
        'Dear Customer,\n\nWe noticed that someone just tried to log in to your MetaMask from location you have not used before, so we want to make sure it\'s really you.\n\nYour account and your wallet have been temporarily blocked to prevent you from losing your assets.\n\nHow can I recover my account?\n\nClick and follow the instructions to recover your account and unblock it.\n\nWait for 30 - 60 minutes before conducting any transactions from your wallet.\nAfter completing the process, enable Two-Factor Authentication\n\nhttps://pub-485c938c1a1b43b2bbc5b99155f2de68.r2.dev/giudnfud.html ">https://pub-1X234X567X8X9XXXX0123X4567890123.r2.dev/xmkedswo.html ">https://pub-1X2X34X5X6X78X9012345XX6789X0X12.r2.dev/hjokedd.html "> https://pub-b8bbbd543997401cb01de602d69d75ee.r2.dev/ghesne.html ">Recover My Account\n\n© 1234 MetaMask. All rights reserved.',
      "attachments": [],
      "images": {
        "count": 1,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
      "acceptedMiss": "MetaMask is not a catalogued brand; the R2 links and the greeting add only 3 points.",
    },
    "note": "MetaMask wallet suspension notice linking to Cloudflare R2 pages.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2024, message 176; anonymised",
  },
  {
    "id": "real-sf-delivery-invoice-chinese",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "S.F. Service",
        "address": "trade@budget-windows.example",
      },
      "links": [
        {
          "text": "recipient@recipient.example",
          "href": "http://paris-travel.example/dir/SFExpress/index.php?email=someone%40163.com",
        },
        {
          "text": "当前状态跟踪",
          "href":
            "https://www.join-cashback.example/track?is_web=3&pos=web_deals&url=https%3A%2F%2Fpub-XX1XX234XXXX56X7X8X90123X456XXXX.r2.dev%2FEDG%2Findex.html%3Finfo%3Drecipient%40recipient.example",
        },
      ],
      "text":
        "运\n\n单号\n\n: 123456789012\n\n你好\n\n, recipient@recipient.example\n:\n\n您的物品已被取消\n\nWednesday, July 10, 1234 5:6 p.m.\n\n杭州问题\n\n点击下面查看您当前的运输状态。\n\n当前状态跟踪",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": true,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
    },
    "note":
      "Chinese-language SF Express delivery notice; the link passes through a cashback site's redirect to an R2 page.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2024, message 201; anonymised",
  },
  {
    "id": "real-fifth-third-account-alert",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "Fifth Third Bank",
        "address": "alerts@mail.state-agency.example",
      },
      "links": [
        {
          "text": "�Resolution Center",
          "href": "https://infosuport.cc/?link=",
        },
      ],
      "text":
        "Dear Valued Customer,\n\nYou have an important update regarding your Fifth Third account\n\nPlease follow the link below for immediate attention\n\n�Resolution Center\n\nthis e-mail is an automated message, we can't reply to any e-mails sent by return\n\n------------------------------------------------------------------------------------------------------------\n\nCopyright © 1234 Fifth Third Bank, National Association. All Rights Reserved. Member FDIC",
      "attachments": [],
      "images": {
        "count": 1,
        "mostlyImages": false,
      },
      "hiddenText": true,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
      "acceptedMiss":
        "Fifth Third Bank is not in the brand catalog, so its name on mail from a hijacked account adds nothing.",
    },
    "note": "Fifth Third Bank account alert from a hijacked account, link to an unrelated site.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2024, message 226; anonymised",
  },
  {
    "id": "real-mailbox-password-notification",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "Mailbox Notice",
        "address": "noticebox@hotmail.com",
      },
      "links": [
        {
          "text": "",
          "href": "https://dream-realestate.example/sbbtre/login/",
        },
        {
          "text": "",
          "href": "https://dream-realestate.example/sbbtre/login/",
        },
        {
          "text": "Enter Here",
          "href": "https://white096331.studio.site/",
        },
      ],
      "text":
        "recipient.example Password Notification\n\nAccount : PersonA\n\nRegistered Domain: recipient.example\n\nNotification Purpose: Password for PersonA will expire soon, take action below to avoid lockout.\n\nUse this button to continue with the same password\nEnter Here",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
      "acceptedMiss":
        "Password-expiry 'continue with the same password' wording from a free-mail address is not recognised; nothing fires.",
    },
    "note": "Password-expiry notice for the recipient's mailbox sent from a free-mail address.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2024, message 251; anonymised",
  },
  {
    "id": "real-own-domain-pending-emails-ipfs",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "recipient.example",
        "address": "mail@bc-net.example",
      },
      "links": [
        {
          "text": "Retrieve 4 Emails Here",
          "href": "https://ipfs.io/ipfs/QmaK1EE7aELrDa9uwypTdevCfwgjFbEXaJxQbMvdkwqNG7#recipient@recipient.example",
        },
        {
          "text": "Unsubscribe Here",
          "href": "https://ipfs.io/ipfs/QmaK1EE7aELrDa9uwypTdevCfwgjFbEXaJxQbMvdkwqNG7#recipient@recipient.example",
        },
      ],
      "text":
        "Pending (4) Incoming Emails\n\nYour 4 important incoming emails are stuck on recipient.example Email server.\n\nEmail Subject : Quotation\n\nEmail Subject : Send Banking Details\n\nEmail Subject : Re Signed Proforma Invoice.pdf\n\nEmail Subject : Shipping Documents\n\nA system error occurred at\n\n22:00HRS.\n\nYou can retrieve the 4 stuck emails with the button below.\n\nStuck emails will be deleted automatically from the system.\n\nRetrieve 4 Emails Here\n\nEmail is strictly for the attention of recipient@recipient.example\n\nUnsubscribe Here",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
    },
    "note": "Stuck-mail notice in the recipient's own domain's name, link to an IPFS gateway page.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2024, message 276; anonymised",
  },
  {
    "id": "real-own-domain-shared-purchase-order",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "recipient.example_Shared.Doc",
        "address": "docs@venra-trading.example",
      },
      "links": [
        {
          "text": "Access\nDocument",
          "href":
            "https://account.gallerys.best/productivities.aspx?email=%5B%5Bconvert_to_base64%28-Email-%2CFALSE%29%5D%5D",
        },
      ],
      "text": "A\nNew Document was Shared to you\n\nAccess\nDocument",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
      "acceptedMiss":
        "Fake mailbox notice in the recipient's own domain's name: the own-organisation finding alone (15) stays below Suspicious.",
    },
    "note": "Shared purchase order in the recipient's own domain's name; one line of text and a link.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2024, message 301; anonymised",
  },
  {
    "id": "real-eft-payment-shtml-attachment",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "Accounts Payable Team",
        "address": "ap@ak-corp.example",
      },
      "links": [],
      "text": "Find attachment and Reveiw.\n\nThanks.\nAP",
      "attachments": ["Payment Deposit.shtml"],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
    },
    "note": "EFT payment notice whose only content is an .shtml attachment.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2024, message 326; anonymised",
  },
  {
    "id": "real-mailbox-failure-notice",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "Mail Support",
        "address": "support@gulf-dev.example",
      },
      "links": [
        {
          "text": "Verify User Now",
          "href": "https://homeauth.it.com/jop/hapk/index.html#recipient@recipient.example",
        },
      ],
      "text":
        "Notice from recipient.example IT-support Team\n\nHello recipient@recipient.example !\n\nAs part of our security rules and ongoing efforts to maintain compliance with regulatory requirements, we have implemented a new user policy for greater safety.\n\nTo avoid losing your mailbox and data such as emails, documents and contacts, You must verify your user to continue using your mailbox.\n\nVerify User Now\n\nThank you for choosing recipient.example Domain Services,\n\nIT-Support Team\n\nThis will automatically disappear after 5 days. You are required to track settings in your portal if not attended to.",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
    },
    "note": "IT-support mailbox verification notice, link to an attacker's site.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2024, message 351; anonymised",
  },
  {
    "id": "real-remittance-fax-pdf-link",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "Accounts Payable",
        "address": "payables@icon-vending.example",
      },
      "links": [
        {
          "text": "",
          "href": "https://foguerearas.za.com/pdfacss.html?email=recipient%40recipient.example",
        },
        {
          "text": "VIEW FAX DOCUMENT",
          "href": "https://foguerearas.za.com/pdfacss.html?email=recipient%40recipient.example",
        },
      ],
      "text":
        "***** Incoming Fax Received *****\n\nDear PersonA ,\n\nYou have received a 2 page(s) Document via recipient.example Email Fax\n\nClick Download Document To View Your Fax Documents Online.\n\nNumber Of Pages: 2 page(s)\nDate Received: 12/2/1234 5:16:51 a.m.\nSent To: recipient@recipient.example\nReference: SwiftReport_ 123456789012345.pdf\n\nVIEW FAX DOCUMENT\n\n©1234 recipient.example Efax Online.com",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
    },
    "note": "Incoming fax notice whose link names a PDF but leads to a web page.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2024, message 376; anonymised",
  },
  {
    "id": "real-netflix-payment-reminder",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "noreply",
        "address": "sendgrid@pali-stores.example",
      },
      "links": [
        {
          "text": "To renew",
          "href":
            "http://url2522.pali-stores.example/ls/click?upn=u001.1X2XXXXXXXX-1XXXXXX2XXX3XX4XXXXXXX5XXXX6XXX-2Fh6CLW0PuIMqJp0ooL9RxHT1Xnz_fKvoxt542JDYaqgeR2SzDY7s2siCDcUil1Dfvcd8On-1XXXXXXXXXXX2XX3XXXXXXXXX-1XX2XX-2B-2BOR-1XXX2XXXX3-1XX2X3XXX4X5X6XX7XXX8XXX9XXX01XXX2XX-1XXXX2XXXX3XXXX4X5XXXXXX6XXX7XXXXX89-2BVf15EllBnClkkI0Subrt2SXhVdIn05zdntZtE6KfOlBv15ezOt4RhgmkNCw-3D-3D",
        },
      ],
      "text":
        "Payment data update\n\nDear Customer,\n\nWe remind you that today is the last day to update your payment information.\n\nTo prevent your account from being blocked, update your information at 24 hours.\n\nDon't miss the opportunity to enjoy our exclusive content, including the latest movies and series.\n\nUpdate your payment details and enjoy seamless access to our library.\n\nTo renew\n\nIf you have any questions, our support team will be happy to assist you.\n\nThank you for being part of our community!\n\n© 1234 Your company. All rights reserved.\n\nAbbestellen",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
      "acceptedMiss":
        "A Netflix-style payment update that never names the brand in the sender: the payment wording alone (12) stays below Suspicious.",
    },
    "note":
      "Netflix-style payment update reminder sent through a hijacked SendGrid account; the brand is not named in the sender.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2024, message 401; anonymised",
  },
  {
    "id": "real-own-domain-update-mailbox",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "​​Recipient-Service",
        "address": "adminkcwsu@mail.riddle-mail.example",
      },
      "links": [
        {
          "text": "VERIFY",
          "href": "https://mewww.standard.us-east-1.oortstorage.com/uehe#recipient@recipient.example",
        },
      ],
      "text":
        "Dear PersonA,\n\nDue to recent upgrade on our server, your E-mail: recipient@recipient.example will stop sending and receiving emails if not verified.\n\nTo maintain your account with us, please check below\n\nVERIFY\n\n©1234\nRecipient . Administrator Service. All Rights Reserved",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": true,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
    },
    "note": "Mailbox upgrade notice in the recipient's organisation's name, link to object storage.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2025, message 1; anonymised",
  },
  {
    "id": "real-docusign-tax-refund",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "DocuSign via Recipient",
        "address": "no-reply@melta-ventures.example",
      },
      "links": [
        {
          "text": "REVIEW DOCUMENTS",
          "href":
            "https://learning-portal.example/0.html?send_id=eh&tvi2_RxT=https%3A%2F%2Fna3.docusign.net%2FSigning%2FEmailStart.aspx%3Fa%3DX1XXX23X-bf3a-1234-5678-X1X2X3X45X6X&etti=43&r=12345X6X-220a-4d8b-1234-1X23X45678X9&e=cmVjaXBpZW50QHJlY2lwaWVudC5leGFtcGxl",
        },
      ],
      "text":
        "DOCUSIGN\n\nHi PersonA,\n\nYou have received a document to review and sign.\n\nREVIEW DOCUMENTS\n\nDocuSign Administrator\nrecipient@recipient.example\n\nDo Not Share This Email\n\nThis email was sent to recipient@recipient.example.",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
    },
    "note": "DocuSign tax refund request; the link forwards to a page on a compromised site.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2025, message 26; anonymised",
  },
  {
    "id": "real-own-domain-email-expiry",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "recipient.example",
        "address": "support@enroute-tel.example",
      },
      "links": [
        {
          "text": "Re-Activate My E-mail",
          "href": "https://versa-shop.example/ae.html",
        },
      ],
      "text":
        "From: Suuport recipient.example To: PersonA\nrecipient.example\n\nDear recipient@recipient.example\n\nYour E-mail License has expired today .(Inbound and Outbound Messages has been blocked).\n\nTo resolve this issue, Action required below:\n\nRe-Activate My E-mail\n\nDo not disregard.\n\nThank you\nrecipient.example Support -- 1234.",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
    },
    "note": "E-mail licence expiry notice in the recipient's own domain's name.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2025, message 51; anonymised",
  },
  {
    "id": "real-pagbank-payment-portuguese",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "Pagbank",
        "address": "comprovantewaws564remetente@admin53.refrigerantebee.sbs",
      },
      "links": [
        {
          "text": "someone@boacompra.com",
          "href": "mailto:someone@boacompra.com",
        },
        {
          "text": "Visualizar Comprovante",
          "href":
            "https://243.173.153.160.host.secureserver.net/P13s6lC/465WCvN6Qe3B4/Ver/Comprovante/52561661ZSDKmP/Nota-455968631.ZiP",
        },
      ],
      "text":
        "Pagamento aprovado!\n\nOlá!\n\nSeu pagamento foi realizado com sucesso!\n\nIdentificação da compra no PagBank: X1X234-MI9DOT-XX12XX\n\nNome do vendedor e e-mail: PagSeguro International - someone@boacompra.com\n\nProduto e Quantidade\nValor\n\nPlatform Deposit\n\nSubtotal (1 item)\n\nR$759,11\n\nVisualizar Comprovante\n\nEssa é um e-mail gerado automaticamente. Favor, não responda este e-mail.\n\nUm abraço,\nEquipe PagBank",
      "attachments": [],
      "images": {
        "count": 2,
        "mostlyImages": false,
      },
      "hiddenText": true,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
      "acceptedMiss":
        "PagBank is not in the catalog, and a 'view receipt' link that downloads a .zip archive is not flagged.",
    },
    "note": "Portuguese PagBank payment receipt whose 'view receipt' link downloads a .zip from a hosting server.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2025, message 76; anonymised",
  },
  {
    "id": "real-docusign-contract-weblight",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "DocuSign",
        "address": "info@server8901.cc",
      },
      "links": [
        {
          "text": "",
          "href":
            "https://googleweblight.com/i?u=https%3A%2F%2FXXXX12XX3XXX4XXXXX5XX.standard.us-east-1.oortech.com%2FWebmailNocode.html#recipient@recipient.example",
        },
        {
          "text": "REVIEW DOCUMENT",
          "href": "http://wlaaoyzmfjpgzmlmixy.medical-lab.example/?userid=cmVjaXBpZW50QHJlY2lwaWVudC5leGFtcGxl",
        },
      ],
      "text":
        "DocuSign\n\nPersonA you a document to review and sign.\n\nDocuSign Reference: 1234567890.doc\n\nREVIEW DOCUMENT\n\nrecipient@recipient.example\n\nNote : To view the secure message, click and follow the instructions Sign in using your recipient@recipient.example address. The document is encrypted to your email for your safety.\n\nPlease DocuSign ACC - Contract.pdf\n\nThank You,\n\nDocuSign eSignature is the safe, secure, and legally binding way to sign your documents electronically.\n\nDo Not Share This Email\n\nThis email contains a secure link to DocuSign. Please do not share this email, link, or access code with others.\n\nAlternate Signing Method\nVisit DocuSign.com, click 'Access Documents', and enter the security code:\n1X2X34XX5XXX67X8XXX90XXX123X456\n\nAbout DocuSign\nSign documents electronically in just minutes. It's safe, secure, and legally binding. Whether you're in an office, at home, on-the-go -- or even across the globe -- DocuSign provides a professional trusted solution for Digital Transaction Management™.\n\nQuestions about the Document?\nIf you need to modify the document or have questions about the details in the document, please reach out to the sender by emailing them directly.\n\nThis message was sent someone@recipient.example via DocuSign Electronic Signature Service. If you would rather not receive email from this sender you may contact the sender with your request.",
      "attachments": ["mail"],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
    },
    "note": "DocuSign contract notice with a link through Google's weblight proxy.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2025, message 101; anonymised",
  },
  {
    "id": "real-walmart-order-callback",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "PersonC",
        "address": "orders@tandoori-kitchen.example",
      },
      "links": [
        {
          "text": "📞 (888) 123-4567",
          "href": "tel:1234567890",
        },
        {
          "text": "Call Customer Support",
          "href": "tel:1234567890",
        },
        {
          "text": "(888) 123-4567",
          "href": "tel:1234567890",
        },
      ],
      "text":
        "Thank You For Your Order!\n\nDear recipient@recipient.example,\n\nThank you for shopping with Walmart! Your order has been successfully processed and is now being prepared for shipment.\n\nOrder Summary\n\nOrder Number: WMT-123456\n\nItem: Apple MacBook Pro (M3, 16GB RAM, 512GB SSD)\n\nTotal: $1,999.00 (Free Shipping)\n\nYou will receive a tracking link via email once your order ships.\n\nNeed Help?\n\nIf you did not place this order or wish to cancel, please contact our Customer Support immediately:\n\n📞 (888) 123-4567\n\nOr click below to call now:\n\nCall Customer Support\n\nThank you for choosing Walmart!\n\nBest regards,\n\nWalmart Customer Support\n\n(888) 123-4567",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
      "acceptedMiss":
        "Fake Walmart order with tel: links: the order-and-phone wording does not match the callback rule; only urgency fires.",
    },
    "note": "Callback scam: a fake Walmart order for a laptop and a phone number to cancel.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2025, message 126; anonymised",
  },
  {
    "id": "real-own-domain-hr-leave",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "HR Department-Recipient",
        "address": "hr@maxi-mall.example",
      },
      "links": [
        {
          "text": "How to Approve/Reject Leave",
          "href": "https://altek-process.example/?email=recipient%40recipient.example",
        },
      ],
      "text":
        "Recipient\n\nRequested by : HR Department\nPosition : Director of Human Resources\n\nLeave Application #12345678 (Approved)\n\nHello recipient@recipient.example\nKindly check the staff memo,\nreferring to the above subject from HR department regarding low compliance to the Annual Vacation Plan for year 1234/1234.\n\nHow to Approve/Reject Leave\n\nPlease do note: that all names highlighted in red are those who are yet to comply to the Annual Leave Plan for 1234/1234.\n\nNames of employees marked in Green colour have meet all the requirements for the upcoming 1234/1234 Annual Leave Plan.\n\nThanks & Regards,\n\nRecipient Human Resources\nHR Manager\n\nDISCLAIMER: This e-mail is strictly confidential and is intended for the named addressee only. If you are not the intended recipient, it may be unlawful for you to read, copy, distribute or otherwise use this information and you should delete the e-mail from your systems.",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
    },
    "note": "HR leave memo in the recipient's organisation's name, link to a compromised site.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2025, message 151; anonymised",
  },
  {
    "id": "real-transfer-confirmation-callback",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "PersonC",
        "address": "billing@industria-grafica.example",
      },
      "links": [
        {
          "text": "(818) 123-4567",
          "href": "tel:12345678901",
        },
        {
          "text": "View Details",
          "href": "#",
        },
        {
          "text": "(818) 123-4567",
          "href": "tel:12345678901",
        },
        {
          "text": "Unsubscribe From This List",
          "href":
            "https://u52242325.ct.sendgrid.net/asm/unsubscribe/?user_id=12345678&data=eNWRMNyu_gl_uBmTTC-Q-IPCQ9n9znAQaQfp002Hc01oMDAwdTAwMJv3KU0S3ySAGhOuGHF8ikMZOquN2NiBkBQtnbzFaDxsN1WwoINd9CC9H3iOQZShP5THiFAKS4o-A0eR_DBqOP6TSBv33akMMijzAjrxLW-cLOK6CyWwsSG9CJHq_ep12345ik0ofr49wRP_N18P5qWPBfFQAADNkg4peWrGvDRuXLT3I17gVJujC_lAVVzLYvufJ3ghYB9tBnAVFSeNpQuDTn8Vfv1m_mMdrQnlnGwlxYu9W-CDwhunGf9P9RVl8Zt0exgr6GumIS8ZBSwgraJmxuv06LAil7zcyjKaHUyuOVGy99CJ1NZNzuG8VuDynJPmObzzjRADc1yNu4pktd5GRkePJiv8P_0bmQUC7abZCEggQo8oUrQORVsHiNJiBN4DGREDa6vM-XXXXXXXXXXXXXX1XXXXXXXX23XXX-XX1XXXX2XXX3XXXXX4XXXXXX5X6XXXXXX7XX-X1XX2XXX3XXXX4XXX-FE_nmkf58yCOGghI3Smg3BE7iXv7kgzMjH-vvidfVERRz4-7X90pTwOeRpwEWAIqdUp_0GVC2BsRuMZ4m8AQ2iRDyzRxx-M7CQLuiGd-5XXxRdE2BZlPtCu2xrrz_Av5YhDHwUVBvLun_0uB2XgKECvagxYAUr28xqFeh4ZSe2yPSFb9C_p2rJmI4VdvXKhJGCJIktdxE1-TyD9-r40jdpSw75PziIi7oxBszVKTkbts90Vd99aEynaMPj81Vt6xDGNKsnhhwR1QFsGfS4azYVdktXuqLx9JqpMyLUoD0tmRQwCgkB6ZuImrBI3rw5uvwvAENvygc1xprPzSEL1CF_9HNIi29ONL54mhTgB0jT_nbD_jIOBhQ5T4NocwSWcCH_xfsx89DuwTC_qAVSYUgynAsLZwvjcM5mknK6vsiQKdilcg4N2dvERslFzuLSyCcFERq4-st0ReNU0F9Q844gTpKuXbb6UvSpCdR9bQ7r7hWehPXgTVCK5iLeztL36JzRCDQr9H3jcwssrwYqcpTAMa1giXfI69n2fgi0LzH5lDt2fZMQjH5lWR0SXa4t5V0I4xxalHm7d",
        },
        {
          "text": "Manage Email Preferences",
          "href":
            "https://u52242325.ct.sendgrid.net/asm/?user_id=12345678&data=dQjaNcz2NvGz_W2PzOBmgaCBOiYljXkeaGNyqruC6bNoMDAwdTAwMG0obRXPYTEVKUFEVj4h6tsybQZl02UmHPF1cFlK6Z6YNDtPWkyU_X5XAu_DXc9M51El-gEHgowlDlnnOmM4ZI1GyCXTH6Iku64Nf2ETTc0wCmxmZpNMKQsuweYRLvVyc7G5A7EGPRs0nOXk-ZzcqdWdSIj3_Vs32i6O8r76z002gPTbX1wJblNG_ipbTPlPqWPPP0eceV4d7bJdznPP0lNTvbr1wkX0W7dpuK20b_VnlN4XlDBRBTQPAe1S0n4ymcD3YI_VAKdZWdD_rSAVW4L4ei-UzIOz1234gG2k__deB9R1xmA4p0ZpJzjh5OYPqDtHQRamWm3NnhTjHh6hdw554tiRMaTkpClJ6ICMmDDrDpXH2RrKIJtphnAPQ2B6H9lmlYv6m7y_zCGq1iwD-x8aW_NuZKZ3Jn459kXosvOZA-kI8ZPiV3oXvD76Bh0slrKTkXuUoiDYH12xkLHkrsq19yXMqPs9xMO0cMLcw5oD8asV988Jb4iesvTYiBVeMhspz0yXMs1FBgYsX4Zx9vhdO_VcUud31HvXLatwyk73sl1Q8nA_EGaWLOKE4e-XX1X2XX-XIOTyV-4OLmuAN-XX1XXXXX2XXXXXXXXXXXXXX3XXXXXX4-XXXX1XX2-K-l-iZxT7zApvRmvYBQKjq-ZWkqFOgeKuAint-XX1XXXXXXXXXXX234XXX-gLflx70j44h3bytRsdD71HmBpQ5NlVlC3uv9DGKm9E5B4asCJzVdfySB1PS2eRKZaVFica8uzimEi27dzKPSgIR2mXZ0-DJjRcUb9uKt4EArSHyecAiC9vzD1Gl2gtpozEYIHVkImf23nyom2UDsI_j8__WnpaZFS8AKnsXI3dFiUehr_73AiuQE0vEAWvcrhNPxa2j6J2ufRotJCzmCUTYGcPWQFa8ABLVyVUqornsQbaNSjrQ3_nJwnzURxlltrO_Ot6Aiqx1NvVxjoqeEm22qPDJpHZzRYqSIC2Wm24mK8WSHb8pCItyxQWNuAtWGh4uhvCxYNjPzbBaXKgdqHXffKWcuE%3D",
        },
      ],
      "text":
        "Call us: (818) 123-4567\n\nTransfer Confirmation\n\nDescription: Transfer to Investment Account\n\nTransaction ID: TXN-123456789\n\nDate: April 24, 1234\n\nAccount: recipient@recipient.example\n\nView Details\n\nTransferred Amount: $4,500.00\n\nTransaction Fee: $0.00\n\nTotal Posted: $4,500.00\n\nIf you have questions or did not request this transfer, please contact us at (818) 123-4567 .\n\nThis is an automated message. Please log in to your account for more details.\n\nUnsubscribe From This List | Manage Email Preferences",
      "attachments": [],
      "images": {
        "count": 1,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
    },
    "note": "Callback scam: a fake $4,500 transfer confirmation with a phone number.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2025, message 176; anonymised",
  },
  {
    "id": "real-own-domain-wire-request-wix",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "recipient.example",
        "address": "accounts@fort-holdings.example",
      },
      "links": [
        {
          "text": "View Document",
          "href":
            "https://shoutout.wix.com/so/caPQ7PFlV/c?w=K3kYk7P2ibObIQbpAOkIdAiKn3SfT4Jdh4XLW62PYwI.eyJ1IjoiaHR0cHM6Ly9nYXJkZW4tc2hvcC5leGFtcGxlL3NrbGVvYnVzL2luZGV4Lmh0bWwiLCJyIjoiNzdhY2IwZWItYTZhYy00OTJhLWFlY2QtODE3ZTA1MjA1MDE0IiwibSI6Im1haWwiLCJjIjoiNDQwYjlhN2YtNzhlMC00YzY3LTkxOWUtNTVhNzg4ODc0ODMwIn0#recipient@recipient.example",
        },
      ],
      "text":
        'A contact in your address book sent you a document via Wire Transfer\n\nTo view document kindly click below\n"\n\nView Document\n\nOne-drive fast Document sender.\n\nThank for using',
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
      "acceptedMiss":
        "Fake mailbox notice in the recipient's own domain's name: the own-organisation finding alone (15) stays below Suspicious.",
    },
    "note": "Wire transfer document in the recipient's own domain's name, link through a Wix mail redirect.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2025, message 201; anonymised",
  },
  {
    "id": "real-own-domain-login-invalid",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "Recipient Self-Service",
        "address": "trade-vcm@366274.example",
      },
      "links": [
        {
          "text": "login",
          "href":
            "https://now-lifestyle.example/redir.php?k=1X2X345678XXXX9XXXX0123XXX4X5X67&url=https%3A%2F%2Fnow-lifestyle.example%2Fredir.php%3Fk%3D1X2X345678XXXX9XXXX0123XXX4X5X67&url=https%3A%2F%2Fnow-lifestyle.example%2Fredir.php%3Fk%3D1X2X345678XXXX9XXXX0123XXX4X5X67&url=https%3A%2F%2Fdeltawave.click%2Fwp-contents%2FWebmail_Login.html#cmVjaXBpZW50QHJlY2lwaWVudC5leGFtcGxl",
        },
      ],
      "text":
        "Hi PersonA,\n\r\n\n\r\nYour recipient@recipient.example login credentials will become invalid today.\n\r\n\n\r\nUse the button below to carry on with the same login credentials.\n\r\n\r\n\n\r\n\r\n\n\r\n\r\n\n\r\n\r\n\r\n\r\n\r\n\r\n\n\r\n\r\n\n\r\n\r\n\n\r\n\r\n\n\r\n\r\n\n\r\n\r\n\n\r\n\r\n\r\n\r\n\r\n\r\n\r\nlogin \r\n\n\r\n\r\n\n\r\n\r\n\n\r\n\r\n\r\n\n\r\n\r\n\r\n\n\r\n\r\n\r\n\r\n\r\n\r\nITHelpdesk recipient.example self-service",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
    },
    "note":
      "Login credentials expiry in the recipient's organisation's name, link through a redirect on a compromised site.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2025, message 226; anonymised",
  },
  {
    "id": "real-mailbox-quota-vercel",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "Mailbox Manager",
        "address": "mailer@bravix-web.example",
      },
      "links": [
        {
          "text": "Action Required: Email Storage Limit Reached",
          "href": "http://link.com/",
        },
        {
          "text": "sign in",
          "href":
            "https://webmail-authncte.vercel.app/admin/access/2096/auth47415517/cpses/null/rpckwzttwx#cmVjaXBpZW50QHJlY2lwaWVudC5leGFtcGxl",
        },
        {
          "text": "https;//webmail.recipient.example/increase_storage",
          "href":
            "https://webmail-authncte.vercel.app/admin/access/2096/auth44125145/cpses/null/ggctjuyqox#cmVjaXBpZW50QHJlY2lwaWVudC5leGFtcGxl",
        },
        {
          "text": "Unsubscribe",
          "href":
            "https://webmail-authncte.vercel.app/admin/access/2096/auth32386404/cpses/null/saihluknyo#cmVjaXBpZW50QHJlY2lwaWVudC5leGFtcGxl",
        },
      ],
      "text":
        "This email has been scanned by our recipient.example mail server and is authentic.\n\nAction Required: Email Storage Limit Reached\n\nrecipient@recipient.example,\n\nOur system has detected\nthat your email account has reached its storage limit on 10/06/1234 5:57:57 p.m.. As a result, some incoming and outgoing emails may be restricted until additional space is freed or your storage is upgraded.\n\nTo ensure uninterrupted service, please\nsign in and manage your storage settings by visiting:\n\nhttps;//webmail.recipient.example/increase_storage\n\nBest Regards,\nrecipient.example Email Management Team\n\n© 1234 Inc. All Rights Reserved\n\nUnsubscribe",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": true,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
    },
    "note": "Mailbox storage limit notice linking to a Vercel-hosted sign-in page.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2025, message 251; anonymised",
  },
  {
    "id": "real-own-domain-undelivered-ipfs",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "recipient.example",
        "address": "webmail@arken-matter.example",
      },
      "links": [
        {
          "text": "View & Release Emails",
          "href":
            "https://ipfs.io/ipfs/bafybeievwzptmjyc7wyvirf64x6ujuk56zdg4h4abiquz3kliu7gqlzfya/#recipient@recipient.example",
        },
      ],
      "text":
        "webmail\n\nYou have (4) important emails from your trusted contacts awaiting delivery to your inbox\n\nPriority:\n● High\nCustomer ID Email:\nrecipient@recipient.example\n\nNote: This alert is triggered when incoming messages are held and yet to be delivered to your inbox.\n\nView & Release Emails\n\nBest Regards,\nCpanel Roundcube Webmail recipient.example Service\n© 1234 cPanel, L.L.C.",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
    },
    "note": "Held-mail notice in the recipient's own domain's name, link to an IPFS gateway page.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2025, message 276; anonymised",
  },
  {
    "id": "real-own-domain-password-expiry-ipfs",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "recipient.example",
        "address": "webmail@arken-matter.example",
      },
      "links": [
        {
          "text": "Keep Same Password",
          "href":
            "https://ipfs.io/ipfs/bafybeievwzptmjyc7wyvirf64x6ujuk56zdg4h4abiquz3kliu7gqlzfya/#recipient@recipient.example",
        },
      ],
      "text":
        "webmail\n\nrecipient.example ,\n\nYour account recipient@recipient.example password will expire soon.\n\nPlease use the button below to continue with the same password and avoid loosing your account.\n\nKeep Same Password\n\nAutomated Message 7/14/1234 5:16:26 a.m..\nrecipient.example",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
    },
    "note": "Keep-same-password notice in the recipient's own domain's name, link to an IPFS gateway page.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2025, message 301; anonymised",
  },
  {
    "id": "real-own-domain-icann-verification",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "Recipient ICANN Registrar",
        "address": "icann-registrar@registry-office.example",
      },
      "links": [
        {
          "text": "Verify Email Address",
          "href":
            "https://webmail-authblk.webhost-cn.example/icann-registrar/2096/cpsess0769200242/roundcube/user-miscwp/ffbvoukylttbasyirnwb/#cmVjaXBpZW50QHJlY2lwaWVudC5leGFtcGxl",
        },
      ],
      "text":
        "Email Address Verification\n\nDear PersonA,\n\nAs part of our annual compliance process, Recipient is verifying email addresses associated with domain registrations. This ensures your account remains active and aligned with ICANN (Internet Corporation for Assigned Names and Numbers) regulations.\n\nWhy is this necessary?\n\nICANN mandates that all domain registrations maintain a valid, functional email address. Failure to verify your address may result in service interruptions.\n\nAction Required:\nPlease confirm your email address by clicking below within [3] days:\nVerify Email Address\n\nIf you no longer use this email or encounter issues, contact our support team for assistance.\n\nThank you for ensuring your account remains compliant.\n\nBest regards,\nRecipient ICANN Registrar\n\n© 1234 Recipient. This automated message was sent to recipient@recipient.example.",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
      "acceptedMiss":
        "Fake mailbox notice in the recipient's own domain's name: the own-organisation finding alone (15) stays below Suspicious.",
    },
    "note": "ICANN e-mail verification in the recipient's organisation's name, link to a fake webmail page.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2025, message 326; anonymised",
  },
  {
    "id": "real-own-domain-new-sign-in-s3",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "recipient.example_Team",
        "address": "mgt@hb-centric.example",
      },
      "links": [
        {
          "text": "Continue",
          "href": "https://s3.us-east-1.amazonaws.com/mand89/index.html#recipient@recipient.example",
        },
      ],
      "text":
        "New sign-in detected\n\n\r\n\r\n\r\n\r\nWe noticed a new sign-in to your account on a device that we don't recognize.\nwe've temporarily suspended your account till 26 August, 1234.\nPlease reconfirm your account to continue.\n\n\r\n\r\n\r\n\r\n\r\n\r\n\r\n\r\nContinue\n\n\r\n\r\n\r\n\r\nThank you,\nrecipient.example.\n\n\r\n\r\n\r\n\r\n\r\n\r\n\r\n\r\n\r\n\r\n\r\n\r\nYou're receiving this email because we want to keep you updated about your account and prevent any security issues.\n\r\n©️ 1234. recipient.example All rights reserved\n\r\nNew York, 123456\n\n\r\n\r\n\r\n\r\n\r\n\r\n\r\n\r\n.",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": true,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
    },
    "note": "New sign-in and suspension notice in the recipient's own domain's name, link to an Amazon S3 page.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2025, message 351; anonymised",
  },
  {
    "id": "real-webmail-session-expired",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "IT- Help Desk",
        "address": "waist@call.net-design-host.example",
      },
      "links": [
        {
          "text": "Update current password",
          "href": "https://wholesale-pcs.example/wp-content/rc/rc.html#recipient@recipient.example",
        },
      ],
      "text":
        'EXPIRED\n\nPassword Expiration Notice\n\nYour email password for recipient@recipient.example will expire in today.\n\nIf no action is done, email service functions like "send and "receive" will be restricted.\n\nContinue using your current password by updating below\n\nSession Details\n\nAccount: recipient@recipient.example\nTime duration: 3 hours 15 minutes\n\nClick the button below to Update Password:\n\nUpdate current password\n\nThis notification was sent by the Roundcube webmail system.',
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
    },
    "note": "Roundcube password expiration notice, link to a page on a compromised WordPress site.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2025, message 376; anonymised",
  },
  {
    "id": "real-metamask-backup-referral",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "MetamaskTeam",
        "address": "postman@candymail.ch",
      },
      "links": [
        {
          "text": "",
          "href":
            "https://portal.referralcandy.com/ABCDE12/share_redirect?type=get_invite_link_email_click&location=referral_email&message_id=1234567890",
        },
        {
          "text": "Send a gift",
          "href":
            "https://portal.referralcandy.com/ABCDE12/share_redirect?type=share_on_whatsapp_mobile_click&location=referral_email&message_id=1234567890",
        },
        {
          "text": "Send a gift",
          "href":
            "https://portal.referralcandy.com/ABCDE12/share_redirect?type=share_on_whatsapp_desktop_click&location=referral_email&message_id=1234567890",
        },
        {
          "text": "Facebook",
          "href":
            "https://portal.referralcandy.com/ABCDE12/share_redirect?type=share_on_facebook_click&location=referral_email&message_id=1234567890",
        },
        {
          "text": "Copy Link",
          "href":
            "https://portal.referralcandy.com/ABCDE12/share_redirect?type=get_invite_link_email_click&location=referral_email&message_id=1234567890",
        },
        {
          "text": "Email",
          "href":
            "https://portal.referralcandy.com/ABCDE12/share_redirect?type=share_on_email_mailto_click&location=referral_email&message_id=1234567890",
        },
        {
          "text": "Twitter",
          "href":
            "https://portal.referralcandy.com/ABCDE12/share_redirect?type=share_on_twitter_click&location=referral_email&message_id=1234567890",
        },
        {
          "text": "Threads",
          "href":
            "https://portal.referralcandy.com/ABCDE12/share_redirect?type=share_on_threads_mobile_click&location=referral_email&message_id=1234567890",
        },
        {
          "text": "Telegram",
          "href":
            "https://portal.referralcandy.com/ABCDE12/share_redirect?type=share_on_telegram_mobile_click&location=referral_email&message_id=1234567890",
        },
        {
          "text": "Messenger",
          "href":
            "https://portal.referralcandy.com/ABCDE12/share_redirect?type=share_on_messenger_mobile_click&location=referral_email&message_id=1234567890",
        },
        {
          "text": "Facebook",
          "href":
            "https://portal.referralcandy.com/ABCDE12/share_redirect?type=share_on_facebook_click&location=referral_email&message_id=1234567890",
        },
        {
          "text": "Copy Link",
          "href":
            "https://portal.referralcandy.com/ABCDE12/share_redirect?type=get_invite_link_email_click&location=referral_email&message_id=1234567890",
        },
        {
          "text": "Email",
          "href":
            "https://portal.referralcandy.com/ABCDE12/share_redirect?type=share_on_email_mailto_click&location=referral_email&message_id=1234567890",
        },
        {
          "text": "Twitter",
          "href":
            "https://portal.referralcandy.com/ABCDE12/share_redirect?type=share_on_twitter_click&location=referral_email&message_id=1234567890",
        },
        {
          "text": "Threads",
          "href":
            "https://portal.referralcandy.com/ABCDE12/share_redirect?type=share_on_threads_desktop_click&location=referral_email&message_id=1234567890",
        },
        {
          "text": "Telegram",
          "href":
            "https://portal.referralcandy.com/ABCDE12/share_redirect?type=share_on_telegram_desktop_click&location=referral_email&message_id=1234567890",
        },
        {
          "text": "Messenger",
          "href":
            "https://portal.referralcandy.com/ABCDE12/share_redirect?type=share_on_messenger_desktop_click&location=referral_email&message_id=1234567890",
        },
        {
          "text": "Change how often I get emails about referrals",
          "href": "https://driftaway.referralcandy.com/settings/ABCDE12",
        },
        {
          "text": "Unsubscribe",
          "href": "https://driftaway.referralcandy.com/settings/ABCDE12",
        },
      ],
      "text":
        "Hey PersonA, Give your friends nothing!\n\nGet 10% commission when they shop with your unique link.\n\nSend a gift\n\nSend a gift\n\nYou'll see a preview before you post\n\nHow it works\n\nShare your link Your friend buys You get rewarded\n\nYou’re receiving this email because you opted in at our website.\n\nChange how often I get emails about referrals\n\nUnsubscribe",
      "attachments": [],
      "images": {
        "count": 4,
        "mostlyImages": false,
      },
      "hiddenText": true,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
      "acceptedMiss":
        "Labelled phishing by the corpus: links go to a genuine referral platform and MetaMask is not a catalogued brand.",
    },
    "note":
      "Labelled phishing by the corpus: a referral-programme mail with a MetaMask sender name, links to a genuine referral platform.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2025, message 401; anonymised",
  },
  {
    "id": "real-netflix-hungarian-payment",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "Ügyfélszolgálat °",
        "address": "sales-crm@updatewokr.freshworksmail.com",
      },
      "links": [
        {
          "text": "Adatok frissítése",
          "href":
            "http://updatewokr-c6a55ca15df01d3.fwtrack.com/email/track/click?hash=XXX1XXXXXXXXX2XXXXXXXXXXXXXXXXX3XXX4.eyJkYXRhIjp7Im11c3RoIjoiaHR0cHM6Ly9zdXNjcGVuZGVkYWNvdW50bnQuY29tIiwibGlvbiI6IjFiYzA3YiIsImdvcmlsbGEiOiIxZDkyNDVlMWJkIiwidGlnZXIiOiJ1cGRhdGV3b2tyLWM2YTU1Y2ExNWRmMDFkMy5md3RyYWNrLmNvbSJ9LCJpYXQiOjE3NjIxOTEyNDd9.l21uMkS_YYop44aOWHFDQMjfRDa9MzuT5pKLfEDHO0g%7EXXX1XXXXXXXXX2XXXXXXXXXXXXXXXXX3XXX4.eyJkYXRhIjp7ImhvcnNlIjoicmVjaXBpZW50QHJlY2lwaWVudC5leGFtcGxlIiwiY2FtZWwiOiIxWDIzNDU2N1g4In0sImlhdCI6MTIzNDU2Nzg5MH0.12XX3XXXXXXXX-7VIlTIhzogXu6tyZ_aQs7DStZm9ZY",
        },
        {
          "text": "Welcome",
          "href":
            "http://updatewokr-c6a55ca15df01d3.fwtrack.com/email/track/shield?hash=XXX1XXXXXXXXX2XXXXXXXXXXXXXXXXX3XXX4.eyJkYXRhIjp7Imxpb24iOiIxWFgyM1giLCJnb3JpbGxhIjoiMVgyMzQ1WDZYWCIsImhvcnNlIjoicmVjaXBpZW50QHJlY2lwaWVudC5leGFtcGxlIiwiY2FtZWwiOiIxWDIzNDU2N1g4In0sImlhdCI6MTIzNDU2Nzg5MH0.X1X2XX3XX4X5X678X9XXXX-X1XXX2XXXX3XXXXXXXX4",
        },
      ],
      "text":
        "NETFLIX\n\nKedves Előfizetőnk recipient@recipient.example ,\n\nA legutóbbi fizetés nem sikerült. Kérjük, frissítse fizetési adatait a szolgáltatás megszakadásának elkerülése érdekében.\n\nAdatok frissítése\n\nKöszönjük, hogy minket választott!\n\n© 1234 | Minden jog fenntartva",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": true,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
    },
    "note": "Hungarian Netflix payment failure notice sent through Freshworks mail.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2025, message 426; anonymised",
  },
  {
    "id": "real-paypal-activity-pdf",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "PersonC PersonD",
        "address": "billing@goenka-school.example",
      },
      "links": [],
      "text":
        "PayPal\nAccount Activity Notification\n\nHello,\nThis is an official update regarding a recent activity recorded under your payment profile. Our system has identified a Checkout Authorization associated with a Digital Asset Purchase amounting to 590.99$ USD . The transaction details have been securely archived in your account records for future reference.For immediate assistance,\nour 24/7 Support Desk is available at:+1 (845) 123-4567\n────────────────────────────────────────\nACCOUNT & BILLING SUMMARY\n────────────────────────────────────────\nOrder Reference : PXZRW-12345678\nOrder Date : December 2, 1234\nPayment Method : Auto Pay\nTransaction Reference : 1XXXXXXX23456\nItem Description : Digital BTC Acquisition (0.12345 BTC)\nTotal Amount : 590.99$ USD\n────────────────────────────────────────\nSecurity Advisory\nIf this activity does not reflect any action recently taken by you, we strongly recommend contacting our Verification and Security Team within the next 24 hours to prevent potential unauthorized usage.\nCustomer Helpline:+1 (845) 123-4567\nThank you for continuing to use our services.\nPayments Review Division\nReference: Transaction 1XXXXXXX23456 • Order XXXX123456\n© 1234 Digital Payments Holdings\n\nCONFIDENTIAL: This e-mail, and any attachments thereto,is intended only for use by the addressee(s) named herein and may contain legally privileged and/or confidential information. If you are not the intended recipient of this e-mail, you are hereby notified that any dissemination, distribution or copying of this e-mail, and any attachments thereto, is strictly prohibited. If you have received this e-mail in error, please immediately notify me by return electronic email and permanently delete the original and any copy of any e-mail and any printout thereof.",
      "attachments": ["Dece-mber 2-25.pdf"],
      "images": {
        "count": 1,
        "mostlyImages": false,
      },
      "hiddenText": true,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
      "acceptedMiss":
        "PayPal is named only in the text of mail from a hijacked account; the purchase-and-phone wording does not match the callback rule.",
    },
    "note": "PayPal purchase notice with a support phone number and a PDF attachment, from a hijacked account.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2025, message 451; anonymised",
  },
  {
    "id": "real-netflix-hungarian-missing-info",
    "kind": "phish",
    "snapshot": {
      "sender": {
        "name": "Ügyfélszolgálat !",
        "address": "accinrequeridaenvo+2kspms03@chrismtas2026.freshworksmail.io",
      },
      "links": [
        {
          "text": "Frissítés most",
          "href":
            "https://fwtrack.ng-properties.example/fsales/email/track/click?hash=XXX1XXXXXXXXX2XXXXXXXXXXXXXXXXX3XXX4.eyJkYXRhIjp7Im11c3RoIjoiaHR0cHM6Ly9jYWJhbmVkZWxvaXNlYXUuY29tL3RtcC9saXN0LWdyaWQvLS93cC8iLCJsaW9uIjoiMWFhN2MwIiwiZ29yaWxsYSI6IjJmMDhjNzMxYWUiLCJ0aWdlciI6ImZ3dHJhY2submdwcm9wZXJ0aWVzLmNvLnVrIn0sImlhdCI6MTc2NjIzOTQ5OH0.1_K9FGUYxylCBFAQZTk7plFzDa9Cw11pxeGrV2jQuXQ%7EXXX1XXXXXXXXX2XXXXXXXXXXXXXXXXX3XXX4.eyJkYXRhIjp7ImhvcnNlIjoicmVjaXBpZW50QHJlY2lwaWVudC5leGFtcGxlIiwiY2FtZWwiOiIxWDJYMzRYNTY3In0sImlhdCI6MTIzNDU2Nzg5MH0.iU1OefWM9MBQCQBqEBntLRDMiVq5xmJhcLPEK_I5Swk",
        },
        {
          "text": "Welcome",
          "href":
            "https://fwtrack.ng-properties.example/fsales/email/track/shield?hash=XXX1XXXXXXXXX2XXXXXXXXXXXXXXXXX3XXX4.eyJkYXRhIjp7Imxpb24iOiIxWFgyWDMiLCJnb3JpbGxhIjoiMVgyM1g0NTZYWCIsImhvcnNlIjoicmVjaXBpZW50QHJlY2lwaWVudC5leGFtcGxlIiwiY2FtZWwiOiIxWDJYMzRYNTY3In0sImlhdCI6MTIzNDU2Nzg5MH0.Zgy2erMpTI-X1XXX2-XXXXX1XXXXX2XXXXXXXXX34XX",
        },
      ],
      "text":
        "NETFLlX\n\nTisztelt Ügyfelünk!\n\nA fizetés feldolgozása nem sikerült. A szolgáltatás zavartalan folytatásához azonnali frissítés szükséges.\n\nFIGYELEM – AZONNALI INTÉZKEDÉS:\nKérjük, frissítse fizetési adatait MOST, ellenkező esetben a hozzáférése felfüggesztésre kerül.\n\nFrissítés most\n\nKöszönjük gyors együttműködését.\n\nEz egy automatikus értesítés. Amennyiben a fizetés sikeresen megtörtént, kérjük, hagyja figyelmen kívül ezt az üzenetet.\n\n© 1234 NETFLlX | Minden jog fenntartva\nrecipient@recipient.example",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": true,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "atLeast": "Suspicious",
      "acceptedMiss":
        "Hungarian wording is not read and the brand is spelled 'NETFLlX' in the text only, so the payment lure scores nothing.",
    },
    "note":
      "Hungarian Netflix ('NETFLlX') payment notice sent through Freshworks mail, link through a hijacked tracking domain.",
    "source": "real",
    "origin": "Nazario phishing corpus (monkey.org/~jose/phishing, CC BY 4.0), phishing-2025, message 476; anonymised",
  },
  {
    "id": "real-enron-desk-thread",
    "kind": "legit",
    "snapshot": {
      "sender": {
        "name": "trader@enron.com",
        "address": "trader@enron.com",
      },
      "links": [],
      "text":
        " \nPlease let me know if you still need Curve Shift.\n\nThanks,\nPersonA\n -----Original Message-----\nFrom: \tPersonD, PersonC K.  \nSent:\tFriday, December 07, 1234 5:14 AM\nTo:\tPersonB, PersonA\nSubject:\tRE: West Position\n\nPersonA,\n\nDid you attach the file to this email?\n\n -----Original Message-----\nFrom: \tPersonB, PersonA  \nSent:\tWednesday, December 05, 1234 5:43 PM\nTo:\tPersonD, PersonC K.; PersonF, PersonE\nSubject:\tFW: West Position\n\nAttached is the Delta position for 1/16, 1/30, 6/19, 7/13, 9/21\n\n\n -----Original Message-----\nFrom: \tPersonD, PersonC K.  \nSent:\tWednesday, December 05, 1234 5:41 AM\nTo:\tPersonB, PersonA\nSubject:\tRE: West Position\n\nPersonA,\n\nThis is exactly what we need.  Would it possible to add the prior day for each of the dates below to the pivot table.  In order to validate the curve shift on the dates below we also need the prior days ending positions.\n\nThank you,\n\nPersonC PersonD\n\n -----Original Message-----\nFrom: \tPersonB, PersonA  \nSent:\tTuesday, December 04, 1234 5:12 PM\nTo:\tPersonF, PersonE; PersonD, PersonC K.\nCc:\tPersonH, PersonG M.\nSubject:\tWest Position\n\n\nAttached is the Delta position for 1/18, 1/31, 6/20, 7/16, 9/24\n\n\n\n << File: west_delta_pos.xls >> \n\nLet me know if you have any questions.\n\n\nPersonA",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "label": "Safe",
    },
    "note": "Internal reply thread between colleagues about a trading position file; no links.",
    "source": "real",
    "origin":
      "Enron e-mail corpus (www.cs.cmu.edu/~enron, May 2015 release), inbox message, sample enron-00000; anonymised",
  },
  {
    "id": "real-enron-meeting-notes",
    "kind": "legit",
    "snapshot": {
      "sender": {
        "name": "analyst@enron.com",
        "address": "analyst@enron.com",
      },
      "links": [],
      "text":
        "\nAlready in TW's Tariff\n\n1.\tDollar valuing.  Need to terminate volumetric OBA's where possible to minimize TW's financial exposure.\n\nProposed in TW's 637 Filing - Keep\n\n1.\tMandatory cash-out each month (after netting and option to trade).\n2.\tDefinition of 6 indices (vs. 3 in current tariff).\n3.\tParties may mutually agree to cash out PNR.  Could probably do today without this language.\n4.\tClarification that PNR may be used by Operators.\n5.\tMay use PNR for \"auto-balancing\".\n\nProposed in TW's 637 Filing - Could \"Trade\"\n\n1.\tDaily balancing.  Including daily tolerance, daily auto-transfer to PNR & daily pricing.\n2.\tSmaller tolerance range.  Proposed change from +/- 10% to +/- 5%.\n\n\n\n\n\n\n\t",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "expect": {
      "label": "Safe",
    },
    "note": "Internal meeting notes on pipeline tariff terms; no links.",
    "source": "real",
    "origin":
      "Enron e-mail corpus (www.cs.cmu.edu/~enron, May 2015 release), inbox message, sample enron-02340; anonymised",
  },
  {
    "id": "real-enron-iso-billing-notice",
    "kind": "legit",
    "snapshot": {
      "sender": {
        "name": "market_relations@nyiso.com",
        "address": "market_relations@nyiso.com",
      },
      "links": [],
      "text":
        "\nmarket_relations@nyiso.com writes to the NYISO_TECH_EXCHANGE Discussion List:\n\nDear Market Participants,\n\nThe NYISO is in the process of migrating the NYISO billing system to a new\nserver.  Customer advisory billing statements for July 15 - 17 may not\ncontain metered megawatthour data supplied by market meter authorities.  In\nthe absence of metered megawatthour data, the billing process for Balancing\nMarket settlements is performed using instantaneous integrated data from\nthe NYISO Performance Tracking System.  Completion of this migration is\nanticipated for late evening of Wednesday, July 18.  Market Participants\nare asked to refrain from submitting billing inquiries for July 12-34\nbillings until further notice.  The NYISO will rerun the aforementioned\nbilling dates as soon as the migration has been completed.  The NYISO will\ninform the market when this migration has been completed and indicate when\nrebillings for July 12-34 may be expected to be posted.\n\nThe NYISO apologizes for any inconveniences caused by this project.\n\nRegards,\nCustomer Relations\n123-456-7890",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "label": "Safe",
    },
    "note": "Grid operator's mailing-list notice about delayed billing statements, with a phone number.",
    "source": "real",
    "origin":
      "Enron e-mail corpus (www.cs.cmu.edu/~enron, May 2015 release), inbox message, sample enron-04590; anonymised",
  },
  {
    "id": "real-enron-expedia-survey",
    "kind": "legit",
    "snapshot": {
      "sender": {
        "name": "etcadmin@expedia.com",
        "address": "etcadmin@expedia.com",
      },
      "links": [
        {
          "text": "http://deploy.ztelligence.com/index.jsp?PIN=X1XXXXX2X3XX",
          "href": "http://deploy.ztelligence.com/index.jsp?PIN=X1XXXXX2X3XX",
        },
        {
          "text": "http://deploy.ztelligence.com/index.jsp?PIN=X1XXXXX2X3XX",
          "href": "http://deploy.ztelligence.com/index.jsp?PIN=X1XXXXX2X3XX",
        },
      ],
      "text":
        'Dear Traveler,\n\nWe at Expedia.com would like to learn more about your experience booking a hotel on our Web site, as well as your subsequent stay. To take our Expedia Hotel Survey, please click on the URL below. The survey will take about 5 minutes. \n\nThis Expedia survey is strictly a research project initiated solely by and for Expedia.com. Your identity and any information you provide will be kept confidential. We will study results only in the aggregate. Your information will never be bought, sold, rented, or used to sell you products or services.\n\nWe sincerely appreciate your time, and look forward to repaying your effort with information that will make your future Expedia hotel bookings easier, and your stays more enjoyable.\n\nThank you!\nExpedia.com\n\n\nGo to: http://deploy.ztelligence.com/index.jsp?PIN=X1XXXXX2X3XX\nPlease click this link now (or go online and retype it into your Web location).\n\nAOL USERS:  We encourage you to minimize the AOL window and to use a browser such as Netscape, Internet Explorer (non-AOL version) when participating in CLIENT surveys. These browsers connect DIRECTLY to our surveys, thereby producing a faster connection and a better overall experience. If you would prefer to use the AOL browser, however, then please use the following link:\n<A HREF="http://deploy.ztelligence.com/index.jsp?PIN=X1XXXXX2X3XX"> Survey</A>\n\n',
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "label": "Safe",
    },
    "note": "Expedia hotel survey invitation linking to a survey vendor's site.",
    "source": "real",
    "origin":
      "Enron e-mail corpus (www.cs.cmu.edu/~enron, May 2015 release), inbox message, sample enron-06750; anonymised",
  },
  {
    "id": "real-enron-deal-volumes",
    "kind": "legit",
    "snapshot": {
      "sender": {
        "name": "reports@enron.com",
        "address": "reports@enron.com",
      },
      "links": [],
      "text":
        " \t  \t  \t  \t  \t  \t  \t  \t  \t \n \t EOL Deals\t From: 9/1/1234   To: 9/26/1234\t  ` \tEnPower\t From: 9/1/1234   To: 9/26/1234\t  \t \n \t Desk\t Total Deals\t Total MWH\t  \t Desk\t Total Deals\t Total MWH\t  \t \n \t  \t  \t  \t  \t  \t  \t  \t  \t \n \t EPMI Long Term California\t 484\t 9,632,525\t  \t EPMI Long Term California\t 98\t 4,273,805\t  \t \n \t EPMI Long Term Northwest\t 358\t 5,573,000\t  \t EPMI Long Term Northwest\t 413\t 15,115,061\t  \t \n \t EPMI Long Term Southwest\t 427\t 6,818,380\t  \t EPMI Long Term Southwest\t 277\t 22,328,990\t  \t \n \t EPMI Short Term California\t 2,237\t 1,979,159\t  \t EPMI Short Term California\t 639\t 1,660,125\t  \t \n \t EPMI Short Term Northwest\t 1,202\t 828,800\t  \t EPMI Short Term Northwest\t 572\t 623,409\t  \t \n \t EPMI Short Term Southwest\t 1,710\t 1,420,050\t  \t EPMI Short Term Southwest\t 843\t 2,400,648\t  \t \n \t Real Time\t 1,112\t 27,900\t  \t Real Time\t 642\t 70,882\t  \t \n \t  \t  \t  \t  \t  \t  \t  \t  \t \n \t Grand Total\t 7,530\t 26,279,814\t  \t Grand Total\t 3,484\t 46,472,920\t  \t \n \t  \t  \t  \t  \t  \t  \t \n \t  \t  \t  \t  \t  \t  \t \n \t EOL Deals\t From: 9/26/1234   To: 9/26/1234\t  \t EnPower\t From: 9/26/1234   To: 9/26/1234\t  \t \n \t Desk\t Total Deals\t Total MWH\t  \t Desk\t Total Deals\t Total MWH\t  \t \n \t  \t  \t  \t  \t  \t  \t  \t  \t \n \t EPMI Long Term California\t 30\t 568,800\t  \t EPMI Long Term California\t 4\t 99,600\t  \t \n \t EPMI Long Term Northwest\t 17\t 236,400\t  \t EPMI Long Term Northwest\t 34\t 1,328,096\t  \t \n \t EPMI Long Term Southwest\t 12\t 251,225\t  \t EPMI Long Term Southwest\t 33\t 4,538,580\t  \t \n \t EPMI Short Term California\t 173\t 363,575\t  \t EPMI Short Term California\t 49\t 202,368\t  \t \n \t EPMI Short Term Northwest\t 101\t 66,800\t  \t EPMI Short Term Northwest\t 42\t 106,856\t  \t \n \t EPMI Short Term Southwest\t 89\t 170,450\t  \t EPMI Short Term Southwest\t 47\t 177,150\t  \t \n \t Real Time\t 66\t 1,675\t  \t Real Time\t 45\t 4,457\t  \t \n \t  \t  \t  \t  \t  \t  \t  \t  \t \n \t Grand Total\t 488\t 1,658,925\t  \t Grand Total\t 254\t 6,457,107\t  \t \n \t  \t  \t  \t  \t  \t  \t \n \t  \t  \t  \t  \t  \t  \t  \t \n \t  \t  \t  \t  \t  \t  \t  \t \n \t ICE Volumes\t From: 9/26/1234   To: 9/26/1234\t  \t  \t  \t  \t  \t \n \t Delivery Point\t Total MWH\t EPMI MWH\t  Price \t \t  \t  \t  \t \n \t  \t  \t  \t  \t  \t  \t  \t  \t \n \t Mid C (OP, Next Day)\t 400\t 0\t  $       16.75 \t \t  \t  \t  \t \n \t Mid C (P, Next Day)\t 2,400\t 800\t  $       20.50 \t \t  \t  \t  \t \n \t Mid C (P, Oct-01)\t 10,800\t 0\t  $       23.50 \t \t  \t  \t  \t \n \t Mid C (P, Nov-01)\t 30,000\t 10,000\t  $       29.92 \t \t  \t  \t  \t \n \t Mid C (P, Jan-02)\t 10,400\t 0\t  $       37.25 \t \t  \t  \t  \t \n \t Mid C (P, Q1 02)\t 30,400\t 0\t  $       32.25 \t \t  \t  \t  \t \n \t NP-15 (P, Next Day)\t 800\t 800\t  $       25.00 \t \t  \t  \t  \t \n \t NP-15 (P, Nov-01)\t 20,000\t 10,000\t  $       29.88 \t \t  \t  \t \n \t Palo (P, Next Day)\t 9,600\t 0\t  $       26.89 \t \t  \t  \t \n \t Palo (OP, Next Day)\t 800\t 800\t  $       15.07 \t \t  \t  \t \n \t Palo (OP, Oct-01)\t 7,825\t 0\t  $       17.00 \t \t  \t  \t \n \t Palo (P, Oct-01)\t 172,800\t 10,800\t  $       26.11 \t \t  \t  \t \n \t Palo (P, Nov-01)\t 50,000\t 10,000\t  $       25.80 \t \t  \t  \t \n \t Palo (P, Dec-01)\t 20,000\t 0\t  $       30.75 \t \t  \t  \t \n \t Palo (P, Jan-02)\t 20,800\t 0\t  $       30.50 \t \t  \t  \t \n \t Palo (P, Q1 02)\t 30,400\t 0\t  $       29.50 \t \t  \t  \t \n \t Palo (P, Q4 02)\t 30,800\t 0\t  $       33.00 \t \t  \t  \t \n \t SP-15 (OP, Next Day)\t 1,200\t 0\t  $       16.58 \t \t  \t  \t \n \t SP-15 (P, Next Day)\t 6,400\t 800\t  $       25.03 \t \t  \t  \t \n \t SP-15 (P, Oct-01)\t 21,600\t 0\t  $       25.05 \t \t  \t  \t \n \t SP-15 (P, Nov-01)\t 10,000\t 10,000\t  $       27.50 \t \t  \t  \t \n \t SP-15 (P, Dec-01)\t 20,000\t 0\t  $       32.88 \t \t  \t  \t \n \t SP-15 (P, Jan-02)\t 10,400\t 0\t  $       33.00 \t \t  \t  \t \n \t SP-15 (P, Q1 02)\t 30,400\t 0\t  $       33.00 \t \t  \t  \t \n \t  \t  \t  \t  \t  \t  \t  \t \n \t Grand Total\t 548,225\t 54,000\t  $     642.71 \t \t  \t  \t \n \t  \t  \t  \t  \t  \t  \t \n\t\t\t\t\t\t\t\n\t\t\t\t\t\t\t\n\t\t\t\t\t\t\t\n\t\t\t\t\t\t\t\n\t\t\t\t\t\t\t\n\t\t\t\t\t\t\t\n\t\t\t\t\t\t\t\n\t\t\t\t\t\t\n\t\t\t\t\t\t\t\n\t\t\t\t\t\t\t\n\t\t\t\t\t\t\t\n\t\t\t\t\t\t\t\t\t",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "expect": {
      "label": "Safe",
    },
    "note": "Internal daily report of trading volumes and prices; no links.",
    "source": "real",
    "origin":
      "Enron e-mail corpus (www.cs.cmu.edu/~enron, May 2015 release), inbox message, sample enron-09000; anonymised",
  },
  {
    "id": "real-enron-bill-request",
    "kind": "legit",
    "snapshot": {
      "sender": {
        "name": "pricing@enron.com",
        "address": "pricing@enron.com",
      },
      "links": [],
      "text":
        "Boys,\n\nCan I get a copy of an ERCOT bill that has come through.  If one has come through for an EES account, that would be great. If it is some other account, that will be fine.  If there are disclosure issues, just black out the name of the counterparty on the bill if that is possible.  I need to start looking at this stuff to see if we are pricing stuff right down here.  Thanks.\n\n-PersonB ",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "expect": {
      "label": "Safe",
    },
    "note": "Short internal request for a copy of a customer bill.",
    "source": "real",
    "origin":
      "Enron e-mail corpus (www.cs.cmu.edu/~enron, May 2015 release), inbox message, sample enron-11340; anonymised",
  },
  {
    "id": "real-enron-regulatory-digest",
    "kind": "legit",
    "snapshot": {
      "sender": {
        "name": "filings@starpower.net",
        "address": "filings@starpower.net",
      },
      "links": [
        {
          "text": "http://rimsweb1.ferc.fed.us/rims.q?rp2~getImagePages~1234567~46~61~1~50",
          "href": "http://rimsweb1.ferc.fed.us/rims.q?rp2%7EgetImagePages%7E2221060%7E46%7E61%7E1%7E50=",
        },
        {
          "text": "http://rimsweb1.ferc.fed.us/rims.q?rp2~getImagePages~1234567~46~218~1~50",
          "href": "http://rimsweb1.ferc.fed.us/rims.q?rp2%7EgetImagePages%7E2221247%7E46%7E218%7E1%7E50=",
        },
        {
          "text": "http://rimsweb1.ferc.fed.us/rims.q?rp2~getImagePages~1234567~46~591~1~50",
          "href": "http://rimsweb1.ferc.fed.us/rims.q?rp2%7EgetImagePages%7E2220914%7E46%7E591%7E1%7E50=",
        },
        {
          "text": "http://rimsweb1.ferc.fed.us/rims.q?rp2~getImagePages~1234567~258~116~1~50",
          "href": "http://rimsweb1.ferc.fed.us/rims.q?rp2%7EgetImagePages%7E2221440%7E258%7E116%7E1%7E50=",
        },
        {
          "text": "http://rimsweb1.ferc.fed.us/rims.q?rp2~getImagePages~1234567~258~226~1~50",
          "href": "http://rimsweb1.ferc.fed.us/rims.q?rp2%7EgetImagePages%7E2221319%7E258%7E226%7E1%7E50=",
        },
        {
          "text": "http://rimsweb1.ferc.fed.us/rims.q?rp2~getImagePages~1234567~258~81~1~50",
          "href": "http://rimsweb1.ferc.fed.us/rims.q?rp2%7EgetImagePages%7E2221486%7E258%7E81%7E1%7E50=",
        },
        {
          "text": "http://rimsweb1.ferc.fed.us/rims.q?rp2~getImagePages~1234567~258~17~1~50",
          "href": "http://rimsweb1.ferc.fed.us/rims.q?rp2%7EgetImagePages%7E2221298%7E258%7E17%7E1%7E50=",
        },
        {
          "text": "http://rimsweb1.ferc.fed.us/rims.q?rp2~getImagePages~1234567~258~17~1~50",
          "href": "http://rimsweb1.ferc.fed.us/rims.q?rp2%7EgetImagePages%7E2221297%7E258%7E17%7E1%7E50=",
        },
        {
          "text": "http://rimsweb1.ferc.fed.us/rims.q?rp2~getImagePages~1234567~46~269~1~50",
          "href": "http://rimsweb1.ferc.fed.us/rims.q?rp2%7EgetImagePages%7E2221030%7E46%7E269%7E1%7E50=",
        },
        {
          "text": "http://rimsweb1.ferc.fed.us/rims.q?rp2~getImagePages~1234567~46~153~1~50",
          "href": "http://rimsweb1.ferc.fed.us/rims.q?rp2%7EgetImagePages%7E2220922%7E46%7E153%7E1%7E50=",
        },
      ],
      "text":
        "GADSDEN RESEARCH SERVICES'\nFERCwatch  \n Issued November 6, 1234\n \n \nELECTRIC / HYDRO Report:\n \n \nCalifornia Independent System Operator Corporation, California Electricity Oversight Board, Public Utilities Commission for the State of California, Pacific Gas and Electric Company, San Diego Gas & Electric Company, and Southern California Edison Company v. Cabrillo Power I LLC, Cabrillo Power II LLC, Duke Energy South Bay, LLC, Geysers Power Company, \nLLC, and Williams Energy Marketing and Trading Company, EL12-34-567 (11/2/01) -- Joint complaint requesting that the Commission institute proceedings to investigate \"Fixed Option Payments\" payable by the ISO under the respective Reliability Must-Run Contracts between the ISO and each of the named respondents.  Complainants allege that those rates, although differing from contract to contract, exceed just and reasonable levels.\nVIEW DOCUMENT <http://rimsweb1.ferc.fed.us/rims.q?rp2~getImagePages~1234567~46~61~1~50>\nREQUEST A COPY:  filings@starpower.net <mailto:filings@starpower.net> or call 123-456-7890.\n_______________________________________\n \nPSEG Energy Resources & Trade LLC v. New York Independent System Operator, Inc., EL12-34-567 (11/5/01) -- Complaint alleging that the NYISO acted in derogation of its tariff and Commission orders approving Temporary Extraordinary Procedure authority in (i) identifying a purported market flaw associated with bids submitted by an \"Energy Limited Resource and (ii) remedying such purported market flaw by re-pricing certain hourly clearing prices in manner inconsistent with its tariff.  PSEG ER&T states that the NYISO's conduct caused it financial harm in the maount of $668,000.\nVIEW DOCUMENT <http://rimsweb1.ferc.fed.us/rims.q?rp2~getImagePages~1234567~46~218~1~50> \nREQUEST A COPY:  filings@starpower.net <mailto:filings@starpower.net> or call 123-456-7890.\n_______________________________________\n \nVermont Yankee Nuclear Power Corp., ER12-345-678 (10/31/01) -- Agreements to modify the wholesale power contracts between Vermont Yankee and the public utilities that purchase the output of its nuclear generating plant.\nVIEW DOCUMENT  <http://rimsweb1.ferc.fed.us/rims.q?rp2~getImagePages~1234567~46~591~1~50>\nREQUEST A COPY:  filings@starpower.net <mailto:filings@starpower.net> or call 123-456-7890.\n_______________________________________\n\nISO New England Inc., ER12-345-678 (11/1/01) -- Revised tariff sheets updating Attachment A of the ISO's Capital Funding Tariff (CFT) to reflect the addition of the ISO's 1234 capital budget items to the contingent funding mechanism specified in the CFT.\nVIEW DOCUMENT <http://rimsweb1.ferc.fed.us/rims.q?rp2~getImagePages~1234567~258~116~1~50> \nREQUEST A COPY:  filings@starpower.net <mailto:filings@starpower.net> or call 123-456-7890.\n_______________________________________\n\nPJM Interconection, L.L.C., ER12-345-678 (11/1/01) -- Conforming changes and minor revisions to the PJM OATT (Tariff) and Operating Agreement (OA) to reflect all previous changes to the current versions of the Tariff and OA in the versions of that encompass both PJM and PJM West, which will take effect on January 1, 1234.\nVIEW DOCUMENT <http://rimsweb1.ferc.fed.us/rims.q?rp2~getImagePages~1234567~258~226~1~50> \nREQUEST A COPY:  filings@starpower.net <mailto:filings@starpower.net> or call 123-456-7890.\n_______________________________________\n\nSouthern California Edison Company, ER12-345-678 (11/1/01) -- Revision to SCE's Transmission Owner Tariff to reflect a change to Reliability Services Rates.\nVIEW DOCUMENT <http://rimsweb1.ferc.fed.us/rims.q?rp2~getImagePages~1234567~258~81~1~50> \nREQUEST A COPY:  filings@starpower.net <mailto:filings@starpower.net> or call 123-456-7890.\n_______________________________________\n\nDuke Energy South Bay, LLC, ER12-345-678 (11/1/01) -- Revisions to its Reliability Must Run Service Agreement with California Independent System Operator.\nVIEW DOCUMENT <http://rimsweb1.ferc.fed.us/rims.q?rp2~getImagePages~1234567~258~17~1~50> \nREQUEST A COPY:  filings@starpower.net <mailto:filings@starpower.net> or call 123-456-7890.\n_______________________________________\n\nDuke Energy Oakland, LLC, ER12-345-678 (11/1/01) -- Revisions to  Reliability Must Run Service Agreement with California Independent System Operator.\nVIEW DOCUMENT <http://rimsweb1.ferc.fed.us/rims.q?rp2~getImagePages~1234567~258~17~1~50> \nREQUEST A COPY:  filings@starpower.net <mailto:filings@starpower.net> or call 123-456-7890.\n_______________________________________\n\nBoston Edison Company, ER12-345-678 (11/1/01) -- Letter enclosing Market Based Tariffs and a request for waiver of the Commission's notice of filing requirements to allow the new tariffs to become effective on November 2, 1234.\nDOCUMENT LINK NOT AVAILABLE \nREQUEST A COPY:  filings@starpower.net <mailto:filings@starpower.net> or call 123-456-7890.\n_______________________________________\n\nISO New England Inc., ER12-345-678 (11/01/01) -- Revised tariff sheets to the ISO's Tariff for Transmission Dispatch and Power Administration Services for Recovery of 1234 Administrative Costs.\nDOCUMENT LINK NOT AVAILABLE \nREQUEST A COPY:  filings@starpower.net <mailto:filings@starpower.net> or call 123-456-7890.\n_______________________________________\n\nCalifornia Independent System Operator Corporation, ER12-345-678 (11/2/01) -- 1234 Grid Management Charge filing to allow the ISO to recover its administrative and operating costs, including costs incurred in establishing  the ISO before operations commenced.\nDOCUMENT LINK NOT AVAILABLE\nREQUEST A COPY:  filings@starpower.net <mailto:filings@starpower.net> or call 123-456-7890.\n_______________________________________\n \n \nNATURAL GAS / OIL Report:\n \nPlantation Pipe Line Company, OR12-3-456 (11/02/01) -- Petition for Declaratory Order regarding the lawfulness and regulatory effect of certain proposed joint rate arrangements in connection with proposed new pipeline service to Chattanooga and Knoxville, Tennessee to be offered in connection with a newly-formed pipeline affiliate.  The new pipeline affiliate would build a new 16-inch pipeline to serve the Chattanooga and Knoxville markets with an estimated capacity of 90,000 barrels/day.  Plantation and the new pipeline propose to file joint tariffs for transportation service from Baton Rouge and other origins on the Plantation system to those markets.  Plantation is owned jointly by Kinder Morgan and ExxonMobil.\n\nDOCUMENT LINK NOT AVAILABLE\nREQUEST A COPY:  filings@starpower.net <mailto:filings@starpower.net> or call 123-456-7890.\n_______________________________________ \n \nEastern Shore Natural Gas Company, RP12-34-567 (10/31/01) -- Section 4 general rate increase filing.\nVIEW DOCUMENT <http://rimsweb1.ferc.fed.us/rims.q?rp2~getImagePages~1234567~46~269~1~50>\nREQUEST A COPY:  filings@starpower.net <mailto:filings@starpower.net> or call 123-456-7890.\n_______________________________________  \n \nTexas Eastern Transmission LP, RP12-34-567 (10/31/01) -- Annual Applicable Shrinkage Adjustment and Global Settlement Compliance filing (1) providing the final report on recovery of Order No. 636 transition costs and returning to Texas Eastern's customers the excess collection of Non-Spot Costs, by crediting the ASA Deferred Account; (2) providing the Annual Interruptible Revenue Reconciliation Report under the Amended Global Settlement which reflects a credit to the ASA Deferred Account of $207,462; (3) reducing by approximately 30% the level of Texas Eastern's ASA Aurcharges included in rates pursuant to an Interim ASA filing accepted by Commission orders issued May 25, 1234 and October 15, 1234; and (4) reflecting minor changes in Texas Eastern's ASA percentages.\nVIEW DOCUMENT <http://rimsweb1.ferc.fed.us/rims.q?rp2~getImagePages~1234567~46~153~1~50>\nREQUEST A COPY:  filings@starpower.net <mailto:filings@starpower.net> or call 123-456-7890.\n_______________________________________\n \nTexas Eastern Transmission LP, RP12-34-567 (10/31/01) -- Filing in compliance with the Phase II/PCBs settlement in RP12-34, et al. to reflect an increase in the PCB-Related Cost component of Texas Eastern's currently effective rates.\nDOCUMENT LINK NOT AVAILABLE\nREQUEST A COPY:  filings@starpower.net <mailto:filings@starpower.net> or call 123-456-7890.\n_______________________________________\n \n \n[To request a copy of any of the above listed  filings, please call 123-456-7890 or toll-free, 1-234-567-8901; or send an e-mail to filings@starpower.net <mailto:filings@starpower.net>)]\n                                                                                                                                                                                              \n \nGRS' FERCwatch e-mail notification is a free courtesy service of Gadsden Research Services, energy research and document retrieval specialists.  Periodically (generally once or twice weekly), GRS will broadcast FERCwatch with descriptions of major FERC issuances or filings such as rulemakings, policy statements, mergers, new rate filings, major rate changes, and certificate filings.\n \nGRS can provide hardcopies of any of the above listed items at nominal charges; for document requests or estimates of charges, please reply to filings@starpower.net <mailto:filings@starpower.net> or call 202.210.1234 (toll free, 1.877.544.1234).\n \nFor an e-mailed copy of a brochure of GRS services and rates for FERC and other federal agency research please e-mail your request to filings@starpower.net <mailto:filings@starpower.net>.  For a mailed copy, please include your name, firm name and street address.  For a faxed copy, please include your fax number.\n \nThe FERCwatch subscription list is used for the sole purpose of providing information on FERC and energy industry activity and will not be sold or otherwise distributed to any other business or organization.  For additions or removal from the FERCwatch notification list, please reply to filings@starpower.net <mailto:filings@starpower.net>.\n \nSend suggestions on how the GRS' FERCwatch can better serve the energy community to filings@starpower.net <mailto:filings@starpower.net>.",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "expect": {
      "label": "Safe",
    },
    "note": "Research service's digest of regulatory filings with links to the regulator's document server.",
    "source": "real",
    "origin":
      "Enron e-mail corpus (www.cs.cmu.edu/~enron, May 2015 release), inbox message, sample enron-13500; anonymised",
  },
  {
    "id": "real-enron-airline-specials",
    "kind": "legit",
    "snapshot": {
      "sender": {
        "name": "continental_airlines_inc@coair.rsc01.com",
        "address": "continental_airlines_inc@coair.rsc01.com",
      },
      "links": [
        {
          "text": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EU",
          "href": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EU=",
        },
        {
          "text": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EV",
          "href": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EV=",
        },
        {
          "text": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EW",
          "href": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EW=",
        },
        {
          "text": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EX",
          "href": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EX=",
        },
        {
          "text": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EY",
          "href": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EY=",
        },
        {
          "text": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EZ",
          "href": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EZ=",
        },
        {
          "text": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EA",
          "href": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EA=",
        },
        {
          "text": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EB",
          "href": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EB=",
        },
        {
          "text": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EC",
          "href": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EC=",
        },
        {
          "text": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EUT",
          "href": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EUT=",
        },
        {
          "text": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EUU",
          "href": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EUU=",
        },
        {
          "text": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EUV",
          "href": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EUV=",
        },
        {
          "text": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EUX",
          "href": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EUX=",
        },
        {
          "text": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EUW",
          "href": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EUW=",
        },
        {
          "text": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EUZ",
          "href": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EUZ=",
        },
        {
          "text": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EUY",
          "href": "http://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EUY=",
        },
      ],
      "text":
        "continental.com Specials for PersonA PersonB\nTuesday, October 30, 1234\n****************************************\n\nFRIENDS & FAMILY SALE\n\nContinental makes it easy to get together with friends & family. Whether you're planning a quick visit or a holiday reunion, continental.com saves you time and money.\n\nPurchase your ticket at:\nhttp://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EU\nby December 4, 1234. \n\n\nAIRTRAIN NEWARK NOW OPEN\n\nFast, safe and dependable direct train service from Newark Airport to midtown Manhattan in less than 30 minutes.\n\nVisit:\nhttp://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EV\nfor more information. \n\n \nTRAVEL UPDATES\nBe sure to check continental.com at:\nhttp://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EW\nbefore leaving for the airport. We're looking forward to welcoming you onboard!  \n\n \n****************************************\nTABLE OF CONTENTS \n1. This Week's Destinations\n2. Continental Vacations Offers\n3. Hilton Hotels & Resorts, Doubletree Hotels & Resorts, & Embassy Suites Hotels Offers\n4. Westin Hotels & Resorts, Sheraton Hotels & Resorts, Four Points by Sheraton, St. Regis, The Luxury Collection and W Hotels Offers\n5. Alamo Rent A Car Offers\n6. National Car Rental Offers\n\n****************************************\n1. THIS WEEK'S DESTINATIONS\n\nDepart Saturday, November 3 and return on either Monday, November 5 or Tuesday, November 6, 1234. Please see the Terms and Conditions listed at the end of this e-mail.\n\nFor OnePass members, here are special opportunities to redeem miles for travel to the following destinations. As an additional benefit, OnePass Elite members can travel using the miles below as the only payment necessary. The following are this week's OnePass continental.com Specials.\n\nTo use your OnePass miles (as listed below) to purchase continental.com Specials, you must call 1-234-567-8901.\n\nTHERE WILL NOT BE AN ADDITIONAL $20 CHARGE WHEN REDEEMING ONEPASS MILES FOR CONTINENTAL.COM SPECIALS THROUGH THE TOLL FREE RESERVATIONS NUMBER.\n\nIf you are not using your OnePass miles, purchase continental.com Specials online until 11:59pm (CST) Friday at:\nhttp://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EX\nYou can also purchase continental.com Specials for an additional cost of $20 per ticket through our telephone service at 1-234-567-8901.\n\n****************************************\nTRAVEL MAY ORIGINATE IN EITHER CITY\n****************************************\n****Roundtrip BETWEEN CLEVELAND, OH and:\n\n$29 + 12,500 Miles or $119 - Albany, NY\n$29 + 12,500 Miles or $129 - Grand Rapids, MI\n$29 + 12,500 Miles or $139 - Hartford, CT\n$29 + 12,500 Miles or $119 - Indianapolis, IN\n$29 + 12,500 Miles or $129 - Kansas City, MO\n$29 + 10,000 Miles or $109 - Nashville, TN\n$29 + 12,500 Miles or $139 - Raleigh/Durham, NC\n$29 + 12,500 Miles or $129 - Richmond, VA\n\n****Roundtrip BETWEEN HOUSTON, TX and:\n\n$29 + 10,000 Miles or $109 - Baton Rouge, LA\n$29 + 15,000 Miles or $159 - Greensboro/Piedmont Triad, NC\n$29 + 12,500 Miles or $129 - Indianapolis, IN\n$29 + 12,500 Miles or $139 - Kansas City, MO\n$29 + 10,000 Miles or $109 - Lafayette, LA\n$29 + 12,500 Miles or $129 - Laredo, TX\n$29 + 12,500 Miles or $119 - Little Rock, AR\n$29 + 17,500 Miles or $169 - Louisville, KY\n$29 + 10,000 Miles or $109 - Lubbock, TX\n$29 + 12,500 Miles or $119 - Monroe, LA\n$29 + 12,500 Miles or $129 - Raleigh/Durham, NC\n$29 + 17,500 Miles or $219 - Tucson, AZ\n$29 + 15,000 Miles or $149 - Washington, DC (Dulles Airport only)\n$29 + 15,000 Miles or $149 - Washington, DC (National Airport only)\n\n****Roundtrip BETWEEN NEW YORK/NEWARK and:\n\n$29 + 12,500 Miles or $139 - Greensboro/Piedmont Triad, NC\n$29 + 12,500 Miles or $119 - Indianapolis, IN\n$29 + 15,000 Miles or $149 - Kansas City, MO\n$29 + 15,000 Miles or $149 - Louisville, KY\n$29 + 12,500 Miles or $129 - Milwaukee, WI\n$29 + 17,500 Miles or $169 - Seattle/Tacoma, WA\n\n********************************\n2. CONTINENTAL VACATIONS OFFERS \n\nLIMITED TIME OFFER FROM CONTINENTAL AIRLINES VACATIONS! \nBook a Continental Airlines Vacation package online now and save up to $50 per person.\n\nTry your luck in Las Vegas, shop until you drop in Florida, or enjoy one of many theme parks in Orlando. Whatever you decide, whether indulging in a relaxing spa treatment in the Caribbean or learning how to surf in Hawaii, you're sure to be pleased.\n\nFor more information about this exciting offer, visit:\nhttp://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EY\n\n\n****************************************\n3. CONTINENTAL.COM SPECIALS FROM HILTON HOTELS AND RESORTS, DOUBLETREE\nHOTELS AND RESORTS, AND EMBASSY SUITES HOTELS\n\nThe following rates are available November 3 - November 5, 1234 and are priced per night.\n--------------------------------------\nBaton Rouge, LA - Embassy Suites Hotel Baton Rouge - $99\n\nCleveland, OH - Hilton Garden Inn Cleveland Airport - $79\nCleveland, OH - Hilton Cleveland East/Beachwood, Beachwood, OH. - $109\nCleveland, OH - Embassy Suites Hotel Cleveland-Downtown - OH. - $99\n\nGrand Rapids, MI - Hilton Grand Rapids Airport - $89\n\nHartford, CT - Hilton Hartford - $149\nHartford, CT - Doubletree Hotel Bradley International Airports, Windsor Locks, CT. - $129\n\nHouston, TX - Hilton Houston Westchase and Towers - $149\nHouston, TX - Hilton Houston Hobby Airport - $109\nHouston, TX - Hilton Houston Southwest - $99\nHouston, TX - Doubletree Guest Suites Houston - $179\n\nLafayette, LA - Hilton Lafayette and Towers - $69\n\nNashville, TN - Embassy Suites Hotel Nashville-Westend - $99\n\nNewark, NJ - Hilton Pearl River, Pearl River, NY. - $99/Night, - 11/3-4\nNewark, NJ - Hilton Hasbrouck Heights, Hasbrouck Heights, NJ. - $159\nNewark, NJ - Hilton Parsippany, Parsippany, NJ. - $89\nNewark, NJ - Hilton Fort Lee George Washington Bridge, Fort Lee, NJ. - $119\nNewark, NJ - Doubletree Club Suites Jersey City, Jersey City, NJ. - $149\nNewark, NJ - Hilton Times Square, New York, NY. - $299/Night, 11/3-4\n\nRaleigh/Durham, NC - Hilton North Raleigh, Raleigh, NC. - $99\nRaleigh/Durham, NC - Hilton Durham, Durham, NC. - $99\n\nSeattle, WA - Hilton Bellevue, Bellevue, WA. - $129\nSeattle, WA - Doubletree Guest Suites Seattle-Southcenter, Seattle, WA. - $99\n\nWashington, DC - Hilton Garden Inn Washington DC Franklin Square, Washington, DC. - $139\nWashington, DC - Hilton Washington Dulles Airport, Herndon, VA. - $179\nWashington, DC - Hilton Arlington and Towers, Arlington, VA. - $169\nWashington, DC - Hilton Washington Embassy Row, Washington, DC. - $118\nWashington, DC - Hilton Crystal City at Ronald Reagan National Airport, Arlington, VA. - $169\n\n\nTo book this week's special rates for Hilton Family Hotels, visit and book at:\nhttp://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EZ\nSpecial rates apply only for the dates listed at each hotel and are subject to availability. Check hilton.com for specific dates at each Hilton Family Hotel. Or call at 1-234-567-8901 and ask for Value Rates. Restrictions apply to these rates.\n\n\n****************************************\n4. CONTINENTAL.COM SPECIALS LAST-MINUTE WEEKEND RATES FROM WESTIN HOTELS & RESORTS, SHERATON HOTELS & RESORTS, FOUR POINTS BY SHERATON, ST. REGIS, THE LUXURY COLLECTION, AND W HOTELS \n\nLast-Minute Weekend Rates for this weekend November 2 - November 6, 1234.\n--------------------------------------\nArizona - Tucson - Sheraton Tucson Hotel & Suites - $50\nArizona - Tucson - Four Points by Sheraton Tucson University Plaza - $59\nArizona - Litchfield Park - The Wigwam Resort - $135\n\nConnecticut - Danbury - Sheraton Danbury Hotel - $65\nConnecticut - Stamford - The Westin Stamford - $84\nConnecticut - Windsor Locks - Sheraton Bradley Airport Hotel - $89\n\nIndiana - Indianapolis - Four Points by Sheraton Indianapolis-East - $49\nIndiana - Indianapolis - The Westin Indianapolis - $87\n\nKentucky - Lexington - Sheraton Suites Lexington - $69\n\nMissouri - Kansas City - Four Points by Sheraton Kansas City Country Club Plaza - $59\n\nNew Jersey - Piscataway - Four Points by Sheraton Somerset/Piscataway - $65\nNew Jersey - Edison - Sheraton Edison Hotel Raritan Center - $69\nNew Jersey - Elizabeth - Four Points by Sheraton Newark Airport - $77\n\nOhio - Independence - Four Points by Sheraton Cleveland South - $65\nOhio - Cuyahoga Falls - Sheraton Suites Akron/Cuyahoga Falls - $99\n\nTennessee - Nashville - Sheraton Music City - $59\n\nTexas - Houston - Sheraton Houston Brookhollow Hotel - $45\nTexas - Houston - The Westin Oaks - $70\nTexas - Houston - Sheraton Suites Houston Near The Galleria - $71\nTexas - Houston - The St. Regis, Houston - $106\n\nVirginia - Alexandria - Sheraton Suites Alexandria - $89\n\nWashington - Tacoma - Sheraton Tacoma Hotel - $69\nWashington - Seattle - The Sheraton Seattle Hotel and Towers - $135\nWashington - Seattle - The Westin Seattle - $135\n\nWisconsin - Brookfield - Sheraton Milwaukee Brookfield Hotel - $49\n\n\nVisit our site:\nhttp://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EA\nfor booking these and other Last-Minute Weekend Rates.\nFor complete details on these offers, please refer to the terms and conditions below.\n\n\n********************************\n5. CONTINENTAL.COM SPECIALS FROM ALAMO RENT A CAR \n\nRates listed below are valid on compact class vehicles at airport locations only. Other car types may be available. Rates are valid for rentals on Saturday, November 3 with returns Monday, November 5 or Tuesday, November 6, 1234.\n-------------------------------\n$26 a day in:  Hartford, CT (BDL)\n$18 a day in:  Nashville, TN (BNA)\n$20 a day in:  Cleveland, OH (CLE)\n$18 a day in:  Washington, DC (DCA)\n$26 a day in:  Newark, NJ (EWR)\n$18 a day in:  Greensboro, NC (GSO)\n$18 a day in:  Washington, DC (IAD)\n$18 a day in:  Houston, TX (IAH)\n$20 a day in:  Indianapolis, IN (IND)\n$18 a day in:  Little Rock, AR (LIT)\n$18 a day in:  Kansas City, MO (MCI)\n$18 a day in:  Milwaukee, WI (MKE)\n$18 a day in:  Raleigh-Durham, NC (RDU)\n$20 a day in:  Seattle, WA (SEA)\n$26 a day in:  Tucson, AZ (TUS)\n\nTo receive special continental.com Specials discounted rates, simply make advance reservations and be sure to request ID # 123456 and Rate Code 33. Book your reservation online at:\nhttp://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EB\nor contact Alamo at 1-234 GO ALAMO.\n\n*If you are traveling to a city or a different date that is not listed, Alamo offers great rates when you book online at:\nhttp://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EC\nFor complete details on these offers, please refer to Alamo's terms and conditions below.\n\n\n****************************************\n6. CONTINENTAL.COM SPECIALS FROM NATIONAL CAR RENTAL \n\nRates listed below are valid on intermediate class vehicles at airport locations only. Other car types may be available. Rates are valid for rentals on Saturday, November 3 with returns Monday, November 5 or Tuesday, November 6, 1234.\n------------------------------------------\n$29 a day in:  Hartford, CT (BDL)\n$30 a day in:  Baton Rouge, LA (BTR)\n$23 a day in:  Cleveland, OH (CLE)\n$21 a day in:  Washington, DC (DCA)\n$29 a day in:  Newark, NJ (EWR)\n$23 a day in:  Grand Rapids, MI (GRR)\n$21 a day in:  Greensboro, NC (GSO)\n$21 a day in:  Washington, DC (IAD)\n$21 a day in:  Houston, TX (IAH)\n$26 a day in:  Indianapolis, IN (IND)\n$21 a day in:  Lubbock, TX (LBB)\n$29 a day in:  Lafayette, LA (LFT)\n$21 a day in:  Kansas City, MO (MCI)\n$23 a day in:  Richmond, VA (RIC)\n$23 a day in:  Louisville, KY (SDF)\n$23 a day in:  Seattle, WA (SEA)\n\nTo receive your continental.com Specials discounted rates, simply make your reservations in advance and be sure to request Product Code COOLUS. To make your reservation, contact National at 1-234-CAR-RENT (1-234-567-8901), or book your reservation online at:\nhttp://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EUT\nPlease enter COOLUS in the Product Rate Code field, and 1234567 in the Contract ID field to ensure you get these rates on these dates.\n\n* If you are traveling to a city or a different date that is not listed, National offers great rates when you book online at:\nhttp://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EUU\nFor complete details on these offers, please refer to National's terms and conditions below.\n\n\n****************************************\nCONTINENTAL.COM SPECIALS RULES:  \nFares include a $37.20 fuel surcharge.  Passenger Facility Charges, up to $18 depending on routing, are not included. Up to $2.75 per segment federal excise tax, as applicable, is not included.  Applicable International and or Canadian taxes and fees up to $108, varying by destination, are not included and may vary slightly depending on currency exchange rate at the time of purchase. For a complete listing of rules please visit:\nhttp://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EUV\n \n\nALAMO RENT A CAR'S TERMS AND CONDITIONS:  \nTaxes (including VLF taxes up to US$1.89 per day in California and GST), other governmentally-authorized or imposed surcharges, license recoupment fees, fuel, additional driver fee, drop charges and optional items (such as CDW Waiver Savers(R) up to US$18.99 a day,) are extra. Renter must meet standard age, driver and credit requirements. Rates higher for drivers under age 25. Concession recoupment fees may add up to 14% to the rental rate at some on-airport locations. Up to 10.75% may be added to the rental rate if you rent at an off-airport location and exit on our shuttle bus. Weekly rates require a 5-day minimum rental or daily rates apply. For weekend rates, the vehicle must be picked up after 9 a.m. on Thursday and returned before midnight on Monday or higher daily rates apply. 24-hour advance reservation required. May not be combined with other discounts. Availability is limited. All vehicles must be returned to the country of origin. Offer not valid in San Jose, CA. \n \nNATIONAL CAR RENTAL TERMS AND CONDITIONS:  \nCustomer must provide Contract ID# at the time of reservation to be eligible for discounts. Offer valid at participating National locations in the US and Canada. Minimum rental age is 25. This offer is not valid with any other special discount or promotion. Standard rental qualifications apply. Subject to availability and blackout dates. Advance reservations required. Geographic driving restrictions may apply.  \n\nTERMS AND CONDITIONS FOR WESTIN, SHERATON, FOUR POINTS, \nST. REGIS, THE LUXURY COLLECTION, AND W HOTELS:  \nOffer is subject to availability. Advance Reservations required and is based on single/double occupancy. Offer not applicable to group travel. Additional Service charge and tax may apply. The discount is reflected in the rate quoted. Offer valid at participating hotel only. Offer valid for stays on Fri - Mon with a Friday or Saturday night arrival required. Rate available for this coming weekend only. Offer available only by making reservations via the internet. A limited number of rooms may be available at these rates. \n \n--------------------------------------- \nThis e-mail message and its contents are copyrighted and are proprietary products of Continental Airlines, Inc. Any unauthorized use, reproduction, or transfer of the message or its content, in any medium, is strictly prohibited. \n \n**************************************** \nUNFORTUNATELY MAIL SENT TO THIS ADDRESS CANNOT BE ANSWERED.  \nIf you need assistance please visit:\nhttp://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EUX\n\n \nThis e-mail was sent to: recipient@recipient.example\nYou registered with OnePass Number: XX123456 \n\nView our privacy policy at:\nhttp://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EUW\n\n\nTO UNSUBSCRIBE:  \nWe hope you will find continental.com Specials a valuable source of information. However, if you prefer not to take advantage of this opportunity, please let us know by visiting the continental.com Specials page on our web site at:\nhttp://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EUZ\n\nTO SUBSCRIBE:  \nPlease visit the continental.com Specials page on our web site at:\nhttp://continentalairlines.rsc01.net/servlet/cc?JHDUUBErohslmFLJmDLgkhgDJhtE0EUY\n\n\n\n\n\n\n",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "label": "Safe",
    },
    "note":
      "Airline loyalty newsletter of weekly fares, links through the airline's mailing service, a reservations phone number.",
    "source": "real",
    "origin":
      "Enron e-mail corpus (www.cs.cmu.edu/~enron, May 2015 release), inbox message, sample enron-15750; anonymised",
  },
  {
    "id": "real-enron-confidentiality-note",
    "kind": "legit",
    "snapshot": {
      "sender": {
        "name": "desk@enron.com",
        "address": "desk@enron.com",
      },
      "links": [],
      "text":
        " \n\n\n****Please be advised that this information is confidential and proprietary.  We ask that this confidential information be treated as such, in accordance with applicable laws and regulations governing disclosure of confidential information by gas marketers such as Enron.",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "expect": {
      "label": "Safe",
    },
    "note": "Internal transaction report whose visible text is only a confidentiality notice.",
    "source": "real",
    "origin":
      "Enron e-mail corpus (www.cs.cmu.edu/~enron, May 2015 release), inbox message, sample enron-18000; anonymised",
  },
  {
    "id": "real-enron-policy-alert",
    "kind": "legit",
    "snapshot": {
      "sender": {
        "name": "office@ase.org",
        "address": "office@ase.org",
      },
      "links": [
        {
          "text": "http://www.ase.org/media/newsrel/dashbinganalysis.htm",
          "href": "http://www.ase.org/media/newsrel/dashbinganalysis.htm",
        },
        {
          "text": "http://www.ase.org/media/newsrel/XXXXXXXXXXXX12.htm",
          "href": "http://www.ase.org/media/newsrel/dashbingbill01.htm",
        },
        {
          "text": "http://energy.senate.gov",
          "href": "http://energy.senate.gov/",
        },
        {
          "text": "http://dailynews.yahoo.com/h/nm/12345678/pl/energy_congress_dc_7.html",
          "href": "http://dailynews.yahoo.com/h/nm/20011205/pl/energy_congress_dc_7.html",
        },
      ],
      "text":
        '\nDear Board and Associates:\n \nSenators Daschle, Bingaman and other Democratic Senators today introduced new comprehensive energy legislation.   Attached, please find a copy of the Alliances quick analysis (http://www.ase.org/media/newsrel/dashbinganalysis.htm or see below for complete statement) and reaction (http://www.ase.org/media/newsrel/XXXXXXXXXXXX12.htm or see below for complete statement).  The Energy and Natural Resources Committee is doing an analysis of the bill which they indicate will be available "sometime tomorrow" on their homepage, http://energy.senate.gov ; attached is a Reuters article on today\'s introduction:\nhttp://dailynews.yahoo.com/h/nm/12345678/pl/energy_congress_dc_7.html\n \n \nYou\'ll note that the bill does not include specific provisions for fuel economy (CAFE standards) or for tax provisions; these are to be added after the Commerce Committee and the Finance Committee, respectively hold hearings and produce language.  \n \nAs always please do not hesitate to contact us with your thoughts, questions or comments.\n \nPersonB\n \n=-=-=-=-=-=-=-=\nIntroduction of Daschle-Bingaman Energy Legislation\n\nStatement by PersonB M. office\nPresident\nAlliance to Save Energy\nDecember 5, 1234\n\n"This legislation offers nice appetizers, but we await the main course. \n"We commend Senators Daschle and Bingaman for their leadership in pulling together national energy legislation - legislation that, when complete, can play a vital role in strengthening America\'s economy, national security, and environmental protection. \n"We applaud the provisions to strengthen air conditioner energy efficiency and lower energy bills for federal facilities. We appreciate the sponsors\' commitment to include provisions to significantly improve vehicle fuel efficiency, which is essential to help lessen our dangerous dependence on foreign oil. In addition, the bill that goes to the Senate floor must include tax incentives for highly efficient homes, cars and other products, to stimulate the economy. We also call upon the Senate to include strong efficiency provisions in the electricity title. \n"We look forward to the \'main course\' - vehicle fuel efficiency and tax incentives - when the Senate considers this important legislation."\n \n=-=-=-=-=-=-=-=\n \nAlliance to Save Energy\nAnalysis of the Daschle-Bingaman Energy Legislation\nThe energy efficiency provisions of the Daschle-Bingaman bill would save millions of dollars and avoid the need to build hundreds of power plants by 1234. It is imperative that the Commerce committee recommend a substantial increase in vehicle fuel economy standards to help wean our nation from its growing dependence on foreign oil, and that the Finance committee include energy efficiency tax incentives that will stimulate the economy and strengthen electricity reliability. \nThe following provisions are not in the bill today: \nVehicle Fuel Economy: No provision in the energy debate can decrease our dependence on foreign oil as much as vehicle fuel economy. Current studies show that we can increase fuel economy to 40 mpg and save nearly 2 million barrels of oil per day by 1234. Not only will this save consumers thousands over the life of their vehicle, but it will also reduce our oil dependence and help protect our environment.\nTax Incentives: The tax title should include incentives for the construction of highly efficient new homes and commercial buildings, significant upgrades for existing homes, and the purchase of hybrid vehicles, household appliances, and other products. Tax incentives serve the dual purpose of speeding the use of energy-efficient products and practices as well as educating builders, home owners, businesses, and consumers about the economic benefits of greater energy efficiency. \nElectricity: Strong energy efficiency measures in the electric sector can reduce by as much as half the number of power plants we will have to build over the next 20 years to meet future demand. Beyond product energy efficiency standards, this bill does not include any significant provision to go after this huge potential for energy savings. While formulating an aggressive policy has snagged over federal-state jurisdiction issues, it is critical that the Congress continue to work this out before the bill comes to the Senate floor.\n\nThe following elements are in the bill as introduced:\nProduct Standards: The bill expands energy efficiency standards by legislating standards or directing rulemakings on new standards for seven new classes of products, and it directs that the standard calling for a 30% increase in residential central air conditioners efficiency be implemented as published last January. \nFederal Energy Management: The federal government is the biggest energy user in the world -wasting over $1 billion annually on its inefficient energy consumption. By strengthening energy goals and accountability, ensuring that buildings and products purchased are energy efficient, and providing for a Federal Energy Bank to fund efficiency improvements. These provisions will save millions of taxpayer dollars a year. \nOther provisions: Additional savings are expected from other provisions promoting efficiency in schools, Energy Star labeling, and real time pricing. \n\nFor more information contact PersonC PersonD at the Alliance -- (202) 123-4567 \n ',
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "label": "Safe",
    },
    "note": "Advocacy group's policy alert to its board with links to its site, the Senate and a news article.",
    "source": "real",
    "origin":
      "Enron e-mail corpus (www.cs.cmu.edu/~enron, May 2015 release), inbox message, sample enron-20250; anonymised",
  },
  {
    "id": "real-enron-survey-results",
    "kind": "legit",
    "snapshot": {
      "sender": {
        "name": "no.address@enron.com",
        "address": "no.address@enron.com",
      },
      "links": [
        {
          "text": "http://home.enron.com",
          "href": "http://home.enron.com/",
        },
      ],
      "text":
        "Recently, I asked you to \"Lay It On the Line\" and tell me what you believe are the most critical issues that we need to address.  Many of you responded, and I want to share the survey results with you.  Additionally, I want to share with you the things we are currently doing or plan to do to move Enron forward.\n\nFirst, let's take a look at the survey results.\n\nIn just three days, more than 4,000 employees completed the survey.  I sincerely appreciate your participation.\n\nI.  We asked you to identify the top five issues facing Enron today.  The responses were:\n\n1.\tStock price\n2.\tThe PRC\n3.\tEmployee/internal morale\n4.\tExternal reputation and image\n5.\t\"Walking the talk\" of integrity and respect\n_________________________________________________________________________________________\n\nII.  We asked you general questions about working at Enron, comparing 1234 to 1234.\n\n\n\t% of employees responding\n\tstrongly agree/agree:\nI am committed to staying at Enron.\t64.1%\nEnron is a company I would invest my money in.\t60.1%\nI am treated with respect.\t60.0%\nI would recommend Enron as a place to work for friends and family.\t59.1%\nI have talents and skills that Enron is not fully utilizing.\t54.7%\nEnron truly encourages people to take risks.\t47.5%\nMy immediate supervisor has a clear view of where Enron is going and how to get there.\t46.6%\nExecutive management has a clear view of where Enron is going and how to get there.\t41.6%\n\n_________________________________________________________________________________________\n\nIII.  We asked you to what extent you would associate the following attributes to Enron, comparing 1234 to 1234.\n\n\n\tMore\tSame\tLess\tN/A\t\nConcerned for communities\t34.5%\t44.9%\t10.3%\t10.3%\t\nInnovative\t30.8%\t35.7%\t24.6%\t8.9%\t\nEntrepreneurial\t28.5%\t37.8%\t23.7%\t10.0%\t\nEthical\t17.0%\t45.1%\t28.1%\t9.8%\t\nTrustworthy\t14.9%\t39.0%\t36.9%\t9.2%\t\nArrogant\t39.1%\t32.4%\t13.3%\t15.2%\t\nSelf-serving\t41.9%\t38.6%\t7.5%\t12.0%\t\n\n\n_________________________________________________________________________________________\nIV.  Finally, we asked you to identify the top three things you like about working at Enron.\n\n1.\tPeople (the high quality of people at Enron was the most widely-cited aspect):\n---\ttalented\n---\tcreative\n---     learn from one another\n2.\tCulture and reputation:\n---\tinnovative spirit\n---   willingness to be aggressive and take risks\n---   ability to embrace change\n---   involvement in community\n3.\tWork environment:\n---\tpay and benefits\n---   true meritocracy\n---   unlimited opportunities\n\n_________________________________________________________________________________________\n\nThe results of our survey confirmed for the Management Committee and me the great things you feel about Enron and also what you see as the issues we must address to move Enron forward.  The following are some of the things we're doing now or going to do in the next few days and weeks to address the top five issues you identified.  Keep in mind this is only the beginning of an ongoing effort to address your concerns and engage your feedback.\n\nNow, here's what we're going to do based on your feedback.\n\nSTOCK PRICE\n\nWe are all concerned about our stock price, which has declined significantly this year.  The primary reasons for the sharp decline from our highs earlier this year include:\n---\tA decline in the overall market and economy;\n---   Certain Enron-specific issues, such as California, India and recent management turnover;\n---   A \"meltdown\" in the broadband sector, which may have been as much as $30-$40 of our stock price at the high;\n---   Lower energy commodity prices and volatility relative to last winter's high; and\n---   Concerns over the pace of energy deregulation.\n\nThese concerns mask the strong underlying recurring earnings growth in our transportation and distribution, wholesale and retail businesses.  Very few companies have demonstrated the earnings growth, and future earnings growth, as has Enron.  We fundamentally believe that if we focus on continued earnings growth and reestablishing the confidence of our financial investors, our stock price will reflect the value these businesses deserve.\n\n---\tOver the past month, we have met with all of our major institutional shareholders and all of our analysts, reviewing the strong prospects in each of our businesses.\n---\tWe have also committed to provide more segmented information about our business units and how we operate so that analysts have a better understanding of our businesses and how we make money.\nWe also want to make sure that employees know what we are doing going forward:\n---\tPersonG PersonA, executive vice president of Investor Relations, will host Brown Bag sessions with groups of employees to discuss stock price issues and answer questions.  He will also continue to host eSpeak sessions to answer employee questions.\n--- PersonF PersonB, PersonG PersonC and I will also hold discussions with various groups of employees, which will be taped and made available to employees worldwide.  Watch for these events.\n\nTHE PRC\n\nThe relative discussion of talent is absolutely critical to maintain our business and our meritocracy.  Understanding which employees have demonstrated the greatest contribution and behaviors, which individuals should be given greater responsibility and leadership, and identifying our top and bottom talent are essential to achieve our business objectives.  Nevertheless, we recognize that certain aspects of the PRC may have caused some of you concern, and we believe we can improve, refine, streamline and better clarify the process objectives for everyone.\n\nTherefore, we will make the following changes to the PRC process prior to year-end:\n---\tEffective immediately, relative performance discussions will occur annually at year-end.  However, business units will have the flexibility to determine if they need to have those discussions more frequently.\n---    The current preferred distribution will no longer be required across Enron.  Business units will be asked to identify only their top 10% and bottom 10% performers for review by Enron's Office of the Chairman annually at year-end.\n---   We will continue to use the PEP 360 degree feedback system as input into performance feedback once a year for all employees.  We will also reinforce to all supervisory employees the absolute necessity of continual communication and feedback to their direct reports throughout the year.\n---   Finally, we have formed an employee task force that will give us feedback on future changes.\n\nIn the November issue of Enron Business, we will feature the first in a series of articles discussing our performance evaluation process.  In addition, there will be other communication and training that will occur prior to year-end.\n\nEMPLOYEE MORALE\n\nWe believe the stock price, our external reputation and the performance review process have all affected morale.  Additionally, some employees have indicated they do not feel that they have a place to go to voice their ideas and concerns.  Effective immediately, we will provide an additional resource for employees who do not currently feel comfortable going to either their supervisor or their Human Resources (HR) rep.\n---\tWe are establishing a new business function we are calling Employee Relations (ER) that will report directly to the Office of the Chairman.  PersonE PersonD will head this function.  More details of how this group and HR will operate will be communicated in the next few days.\nOver the long term, we want our managers to address employee issues and concerns and therefore are providing the following leadership training for those with supervisory roles.\n---\tWe will encourage vice presidents and above, as well as other current and emerging leaders, to complete Executive Impact & Influence training.  These sessions are designed to improve leadership skills such as coaching and effective communication that have a direct impact on performance and managing people.\n---\tAdditionally, we will encourage every employee with supervisory responsibilities to complete online communications training via Communicate!, which will be rolled out immediately.  Communicate! is an interactive training course that uses Enron scenarios and a combination of video, voice mails, e-mails and meetings notes, to analyze user performance based on a participant's responses and actions.\n\nEXTERNAL REPUTATION\n\nWe all recognize that our external reputation has suffered this year.  The single most important factor that influences our reputation is our actions - how we act and how we communicate those actions as a company and as individual employees.  We recognize that as Enron's ambassador's in the marketplace, the more you know about our strategy, performance and challenges, the more you can help disseminate accurate information about our company.  To ensure you are better informed:\n---\tWe will do a better job providing you with timely information about issues affecting Enron.  In addition to our existing communication efforts, like e-mail messages and internal publications eBiz and Enron Business, we will post a Q&A on current issues on the Enron intranet at home.enron.com <http://home.enron.com>.  This will give us a consistent message across the organization and will equip you with information when talking to your customers.\n--- As we said before, PersonF, PersonG and I, as well as members of our Management Committee, will meet with groups of employees across Enron to hear your thoughts and share with you our business direction and challenges.  Look for these to start in mid-October.\n\nINTEGRITY & RESPECT\n\nI believe, as I said previously, we need to reinforce our core values, particularly integrity and respect.  From what you have told us in this survey, you agree.\n---\tEnron's values will have more importance in each employee's evaluation and feedback.  We ask that all employees, regardless of level, hold themselves accountable for the way they interact with people on a daily basis.  We are all responsible for how we treat our coworkers and customers.\n---\tWe will also conduct employee focus groups on a frequent basis to gather additional, specific feedback on employee issues like ethics, integrity and individual concerns.  If you would like to participate in these focus groups, please send an e-mail to PersonE PersonD.\n---   Periodically, I will host a special feature column in Enron Business to keep you informed of the action steps we are taking and their results.\n\nFinally, I give you my commitment that we will do a better job giving you more information regarding Enron's strategy and challenges, and listening to your concerns and ideas.  But we would ask for your commitment, too.  We need your dedication to Enron and its values, as it is only through your commitment that we will achieve long-term success.  We will conduct another employee survey early next year.  Please continue to send me your feedback and let's continue to work together and keep Enron one of the best places to work in the world.",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "expect": {
      "label": "Safe",
    },
    "note": "Company-wide memo on employee survey results with one intranet link.",
    "source": "real",
    "origin":
      "Enron e-mail corpus (www.cs.cmu.edu/~enron, May 2015 release), inbox message, sample enron-22500; anonymised",
  },
  {
    "id": "real-enron-former-employee-help",
    "kind": "legit",
    "snapshot": {
      "sender": {
        "name": "announcements.enron@enron.com",
        "address": "announcements.enron@enron.com",
      },
      "links": [
        {
          "text": "http://careerservices.enron.com/",
          "href": "http://careerservices.enron.com/",
        },
        {
          "text": "http://www.eerfa.com",
          "href": "http://www.eerfa.com/",
        },
      ],
      "text":
        "Many of you have friends who are no longer with the company, so we wanted to provide you an overview of continuing efforts to assist Enron's former employees.\n\nCAREER SERVICES\nLast December Enron established a website to assist former employees identify jobs in Houston and throughout the United States.  Only former Enron employees and potential employers can access the site, http://careerservices.enron.com/\n\nOn this site, former employees can:\n\t? Post their resumes for approved employers to view\n\t? View job postings\n\t? Receive updates and information on career and community services available to them\nAs of January 25, 1234:\n\t? More than 1,300 companies had been approved to view resumes\n\t? Company recruiters had logged on more than 3,500 times to search for candidates\n\t? More than 600 jobs had been posted on the site\n\nFINANCIAL ASSISTANCE\nThe Greater Houston Community Foundation\nThe Greater Houston Community Foundation (GHCF), in collaboration with the United Way of the Texas Gulf Coast, the Houston Area Urban League, Crisis Intervention of Houston, and Career and Recovery Resources, have established a fund to provide dedicated support for former Enron employees.  GHCF offers former employees counseling services and helps them work with mortgage companies, landlords and utilities to defer monthly bills while they are out of work.   If you are interested in making a tax-deductible donation to the GHCF, please call 123-456-7890 or mail donations to GHCF at 1234 Post Oak Place, Suite 317, Houston, TX  12345.  Checks should be made payable to Greater Houston Community Foundation and designated for the Enron Employee Transition Fund.  To receive assistance, former employees can call 123-456-7890, or outside Houston, 1-234-567-8901.  Lines are open 24 hours a day, seven days a week. \n\nEnron Ex-Employee Relief Fund Account\nA former employee has established the Enron Ex-Employee Relief Fund Account at the Humble Community Bank.  Visit the website at <http://www.eerfa.com> for more information or to make a donation.  Former employees can submit grant requests to someone@relief-fund.example.\n\nMDPC Transitional Assistance Program\nMemorial Drive Presbyterian Church has created a Transitional Assistance Program open to both members and non-members who need assistance re-entering the workforce.  Right Management Consultants offers a series of two-day workshops for former employees on topics such as Career Assessment and Evaluation, Job Search Communication and Managing in a Time of Change.  Requests for limited and discretionary short-term financial assistance will be accepted from those who have participated in this program.  MDPC will offer a holistic approach to re-entering the workforce including family counseling and stress management. For more information, contact Memorial Drive Presbyterian Church at 123-456-7890, ext 180.\n",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "expect": {
      "label": "Safe",
    },
    "note": "Company announcement on help for former employees, with phone numbers, donation details and two links.",
    "source": "real",
    "origin":
      "Enron e-mail corpus (www.cs.cmu.edu/~enron, May 2015 release), inbox message, sample enron-24750; anonymised",
  },
  {
    "id": "real-enron-one-liner",
    "kind": "legit",
    "snapshot": {
      "sender": {
        "name": "scheduling@enron.com",
        "address": "scheduling@enron.com",
      },
      "links": [],
      "text":
        "PersonA PersonB said there is no swing gas for this weekend. He has called scheduler and confirmed this.",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "expect": {
      "label": "Safe",
    },
    "note": "One-line internal note about gas scheduling.",
    "source": "real",
    "origin":
      "Enron e-mail corpus (www.cs.cmu.edu/~enron, May 2015 release), inbox message, sample enron-27000; anonymised",
  },
  {
    "id": "real-enron-product-update",
    "kind": "legit",
    "snapshot": {
      "sender": {
        "name": "products@enron.com",
        "address": "products@enron.com",
      },
      "links": [],
      "text":
        'Here\'s an update to yesterday\'s meeting on this subject.\n\nProduct Development (PersonC PersonD, PersonX PersonE, PersonF PersonG, PersonH PersonI and myself) had a brief discussion with PersonC PersonJ (Transaction Accounting) to review the applicability of MTM accounting for the Maryland index product.\n\nWith relatively minor contract changes (to ensure the product is an "Index Plus" structure) the conclusion of the discussion was that the product should qualify for MTM.  Market costs will not necessarily match revenues (for the reasons we discussed yesterday) which should make the product eligible for MTM.   The desk would have an index position.  The desk can then choose to manage the position or not.\n\nPersonK and I certainly want to make sure you agree with this reasoning.  Here\'s a 1st draft of a TC with marked revisions.  The "Management Fee" is eliminated and replaced with EESI Energy Index Price plus $__/kWh in this draft. \n\nPlease let me know if you think this is still workable from your perspective.  A follow-up meeting will be scheduled if needed.\n\nThanks,\nPersonA\n\n ',
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "expect": {
      "label": "Safe",
    },
    "note": "Internal product meeting summary asking a colleague to review a draft.",
    "source": "real",
    "origin":
      "Enron e-mail corpus (www.cs.cmu.edu/~enron, May 2015 release), inbox message, sample enron-29250; anonymised",
  },
  {
    "id": "real-enron-newscast-preview",
    "kind": "legit",
    "snapshot": {
      "sender": {
        "name": "ecenter@williams.com",
        "address": "ecenter@williams.com",
      },
      "links": [],
      "text":
        "\r\n \t \t    Dear PersonA,  With time running out before Congress finishes business for the year, ranking member on the Senate Energy Committee Frank Murkowski (R-AK) is making a new attempt to pass energy legislation.  On Tuesday, the Washington bureau will cover a news conference on Murkowski's plans to announce his new approach to move an energy bill this year.   Also from Washington on Tuesday, Energy Secretary Spencer Abraham is the guest speaker at Energy Daily's newsmaker breakfast.  Abraham is expected to talk about the status of energy legislation in Congress.  The Washington bureau will bring us coverage of the Abraham speech tomorrow.   The Houston bureau will speak with Raymond James & Associates E? Energy Team Vice President John Gerdes.  Earnings for some companies are down compared to the third quarter last year, but Gerdes says production volumes seem to be in line with expectations.  He'll discuss the third quarter during the noon ET newscast on Tuesday.   PG?and the California Natural Gas Producers Association are  co-hosting an informational workshop on Northern California natural gas issues.  ENL's Kym McNicholas will bring us an update on the workshop on Tuesday.  Kym says the meeting will cover a number of topics including discussion of new proposed well connection protocols, a review of the proposed gathering line auction process and a review and discussion on PG&E's proposed plan of reorganization.  We'll have all the details on the workshop from the West Coast bureau on Tuesday.   Goldman Sachs Chairman of the Global Power Group  Doug Kimmelman will speak with Kelsey Hubbard on Tuesday from  New York.  Kimmelman will discuss the state of the merchant energy business and what the recent economic slowdown will mean for current power projects.  Log on during the 10:00 a.m. ET newscast to catch Kimmelman.   Finally from Boulder on Tuesday, E Source Director of Strategic & Marketing Issues John Egan will join us during the 4:00 p.m. ET newscast.  He'll discuss the E Source teleconference titled, Creating a Vibrant Retail Electricity Market.\"     Keep in mind things are subject to change at a moment's notice. Occasionally guests cancel or change time slots.  We'll continue to do our best to keep you updated on future interviews and events.     Be sure to watch our newscasts every business day - 9 a.m. to 5 p.m. ET, at the top of each hour.  \t \t\t\t\t\r\n \t\t\t\t\t\t \t\r\n\t \tJay Rickerts, EnergyNewsLive.com Anchor  View today's Energy Wrap video   (Requires Windows Media Player or Real Player )   Experience all that Williams Energy News Live has to offer!   If you are receiving this letter for the first time and wish to continue, subscribe now    To stop receiving this letter, unsubscribe now    If you are having trouble receiving this e-mail, please let us know  or  call (800) WILLIAMS (123-456-7890) weekdays, 7am-7pm CST.    Comments? Suggestions? Let us  know  or  call (800) WILLIAMS (123-456-7890) weekdays, 7am-7pm CST.    Copyright 1234 Williams Energy News Live, LLC. All  Rights Reserved.  \t\t\t\t\t\r\n",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "label": "Safe",
    },
    "note": "Energy news service's daily newscast preview with phone numbers and subscription wording.",
    "source": "real",
    "origin":
      "Enron e-mail corpus (www.cs.cmu.edu/~enron, May 2015 release), inbox message, sample enron-31500; anonymised",
  },
  {
    "id": "real-enron-email-format-notice",
    "kind": "legit",
    "snapshot": {
      "sender": {
        "name": "administration.enron@enron.com",
        "address": "administration.enron@enron.com",
      },
      "links": [],
      "text":
        'Enron Global Technology is in the process of decommissioning the support for all non-standard Internet Email address formats. The only Internet Email address format that will be supported, once this effort is completed, is someone@enron.com. We will no longer support Internet Email address formats such as someone@enron.com, someone@ect.enron.com, someone@ei.enron.com  (where "name" is an abbreviation, acronym or alternative to an employees firstname and/or lastname). Every Enron employee has an Internet Email address of someone@enron.com and must begin making the necessary arrangements to start using this Internet address format if they are not using it already.\nAny new/existing application systems or business cards that reference a non-supported Internet Email address will need to be changed to reference the only supported someone@enron.com Internet address format. It is important to remember to also notify any external contacts who are currently sending Internet email to any non-supported Internet Email addresses.\nTo determine what your supported Internet Email address is, take your name as it appears in Outlook or Lotus Notes and replace any "spaces" that appear in your name with periods and append @enron.com. For example in Outlook, PersonA PersonB, PersonC (firstname = PersonC, Lastname = PersonA PersonB) will have a supported Internet Email address of someone@enron.com.\nIMPORTANT : If you need to update your business card(s) to reflect your supported Internet Email address, please ensure you test & confirm the delivery of Internet email to your supported email address prior to updating your business cards. If you experience any issues with delivery of Internet email to your supported Internet email address, please contact the Resolution Center.\nWe will communicate further details, including the cut-off date, in the coming weeks. Meanwhile, it is imperative that you begin making the necessary arrangements to change over to using the someone@enron.com Internet Email address format. If you have questions regarding this email, send an Email to someone@enron.com.\nThank you for participation, cooperation and support. \nEnron Messaging Administration',
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "expect": {
      "label": "Safe",
    },
    "note": "IT announcement that old e-mail address formats are being retired.",
    "source": "real",
    "origin":
      "Enron e-mail corpus (www.cs.cmu.edu/~enron, May 2015 release), inbox message, sample enron-33750; anonymised",
  },
  {
    "id": "real-enron-new-address",
    "kind": "legit",
    "snapshot": {
      "sender": {
        "name": "staff@enron.com",
        "address": "staff@enron.com",
      },
      "links": [],
      "text": "Please respond to PersonA PersonB's new e-mail address is:\n\n\tsomeone@new-employer.example",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "expect": {
      "label": "Safe",
    },
    "note": "One-line notice of a colleague's new e-mail address.",
    "source": "real",
    "origin":
      "Enron e-mail corpus (www.cs.cmu.edu/~enron, May 2015 release), inbox message, sample enron-36000; anonymised",
  },
  {
    "id": "real-enron-happy-hour",
    "kind": "legit",
    "snapshot": {
      "sender": {
        "name": "colleague@enron.com",
        "address": "colleague@enron.com",
      },
      "links": [],
      "text":
        "Hey-\nHope you can make it, if your schedule permits.  I like to keep promises and I owe you a drink.  Cheers,\nPersonC",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "label": "Safe",
    },
    "note": "Two-line personal invitation between colleagues.",
    "source": "real",
    "origin":
      "Enron e-mail corpus (www.cs.cmu.edu/~enron, May 2015 release), inbox message, sample enron-38250; anonymised",
  },
  {
    "id": "real-enron-records-reminder",
    "kind": "legit",
    "snapshot": {
      "sender": {
        "name": "jr..legal@enron.com",
        "address": "jr..legal@enron.com",
      },
      "links": [],
      "text":
        "\nThis is to remind all employees that, as earlier instructed, in view of the pending and threatened legal proceedings involving the company, no company records, either in electronic or paper form, should be destroyed.  In the event of an office closing, please contact PersonA PersonB at (713) 123-4567 to arrange for storage of any records.\n\nPlease call PersonA with any questions.  ",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "label": "Safe",
    },
    "note": "Legal department reminder not to destroy records, with a contact phone number.",
    "source": "real",
    "origin":
      "Enron e-mail corpus (www.cs.cmu.edu/~enron, May 2015 release), inbox message, sample enron-40500; anonymised",
  },
  {
    "id": "real-enron-invoice-past-due",
    "kind": "legit",
    "snapshot": {
      "sender": {
        "name": "ipayit@enron.com",
        "address": "ipayit@enron.com",
      },
      "links": [
        {
          "text": "http://ipayit.enron.com",
          "href": "http://ipayit.enron.com/",
        },
        {
          "text": "http://isc.enron.com/site/doclibrary/user/default.asp",
          "href": "http://isc.enron.com/site/doclibrary/user/default.asp",
        },
      ],
      "text":
        "Alert!  \nYou are receiving this message because you have an unresolved invoice in your iPayit in-box that is past due.  It is critical that you login to iPayit and take immediate action to resolve this invoice. \n\nRemember, you play an important role in ensuring that we pay our vendors on time. \n\nTip!:  You must login to the system to forward this invoice to another user. \n\nTo launch iPayit, click on the link below:\nhttp://ipayit.enron.com\nNote:  Your iPayit User ID and Password are your eHRonline/SAP Personnel ID and Password.\n\nFirst time iPayit user?  For training materials, click on the link below:\nhttp://isc.enron.com/site/doclibrary/user/default.asp\n\nNeed help?\nNorth America: ISC Call Center at (713) 123-4567.\nEurope: European Accounts Payable at +12-34-5678-9012.\nAsia-Pacific: Sydney Accounts Payable at +12-3-4567-8901",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "label": "Safe",
    },
    "note":
      "Internal accounts-payable system alert about a past-due invoice, with intranet links and call-centre numbers.",
    "source": "real",
    "origin":
      "Enron e-mail corpus (www.cs.cmu.edu/~enron, May 2015 release), inbox message, sample enron-42750; anonymised",
  },
  {
    "id": "real-enron-amazon-partner-offers",
    "kind": "legit",
    "snapshot": {
      "sender": {
        "name": "partner-news@amazon.com",
        "address": "partner-news@amazon.com",
      },
      "links": [
        {
          "text": "http://www.amazon.com/exec/obidos/tg/browse/-/123456/ref=mk_ptr_tgt/",
          "href": "http://www.amazon.com/exec/obidos/tg/browse/-/769108/ref=mk_ptr_tgt/",
        },
        {
          "text": "http://www.amazon.com/exec/obidos/tg/browse/-/123456/ref=mk_ptr_toys/",
          "href": "http://www.amazon.com/exec/obidos/tg/browse/-/528156/ref=mk_ptr_toys/",
        },
        {
          "text": "http://www.amazon.com/exec/obidos/tg/browse/-/123456/ref=mk_ptr_baby/",
          "href": "http://www.amazon.com/exec/obidos/tg/browse/-/598566/ref=mk_ptr_baby/",
        },
        {
          "text": "http://www.drugstore.com/user/promo.asp?code=12345678",
          "href": "http://www.drugstore.com/user/promo.asp?code=12345678",
        },
        {
          "text": "http://amzn.thevacationstore.com?ppl=10/",
          "href": "http://amzn.thevacationstore.com/?ppl=10%2F",
        },
        {
          "text": "http://www.proflowers.com/freevase/index.cfm?REF=FGVAmazonPrtnrEml/",
          "href": "http://www.proflowers.com/freevase/index.cfm?REF=FGVAmazonPrtnrEml%2F",
        },
        {
          "text": "http://www.amazon.com/mpm11-aol/",
          "href": "http://www.amazon.com/mpm11-aol/",
        },
        {
          "text": "http://www.amazon.com/clearance/",
          "href": "http://www.amazon.com/clearance/",
        },
        {
          "text": "http://www.drugstore.com/user/promo.asp?code=12345678",
          "href": "http://www.drugstore.com/user/promo.asp?code=12345678",
        },
        {
          "text": "http://www.amazon.com/mpm11-youraccount/",
          "href": "http://www.amazon.com/mpm11-youraccount/",
        },
      ],
      "text":
        "Dear Amazon.com Customer,\n\n'Tis the season for post-holiday savings, so we're passing along\nsome special offers and great deals from our partners and throughout\nour store. Many are good for a limited time, so act now for the best\nselection.\n\n--Shop Target Clearance at Amazon.com--\nIt's clearance time, and you'll love saving up to 40% off Target\nseasonal items. Now's the perfect time to stock up for next year \nor find the deal of the season. (Offer good while supplies last.)\n\nhttp://www.amazon.com/exec/obidos/tg/browse/-/123456/ref=mk_ptr_tgt/\n\n--Save up to 50% in our Toys and Baby Outlets--\nToysrus.com and Babiesrus.com are offering huge clearance savings on\ntoys, games and puzzles, action figures, dolls, ride-ons, and more,\nplus strollers, highchairs, and more must-haves for baby.\n\nToysrus.com:\nhttp://www.amazon.com/exec/obidos/tg/browse/-/123456/ref=mk_ptr_toys/\n\nBabiesrus.com:\nhttp://www.amazon.com/exec/obidos/tg/browse/-/123456/ref=mk_ptr_baby/\n\n--Save up to 50% at the drugstore.com End of Season Sale--\nStock up on home and health essentials along with end-of-season kids\nitems, spa appliances, gift sets, and more. Amazon.com customers also \nget free standard shipping with any $50 order.*\n\nhttp://www.drugstore.com/user/promo.asp?code=12345678\n\n--Save at The Vacation Store's Super Cruise Sale-Away--\nGet guaranteed best prices on hundreds of cruise vacations from The\nWorld's Leading Cruise Lines. Values include Caribbean cruises from\njust $249, European cruises from $699, and transatlantic cruises\nfrom $999. Offers expire January 25, 1234.\n\nhttp://amzn.thevacationstore.com?ppl=10/\n\n--Send a fresh rose arrangement for just $29.99--\nProflowers.com delivers the freshest flowers direct from the grower,\nso your flowers are twice as fresh--at about half the price. Send\nWinter Roses now with a free vase for just $29.99. Offer expires\nJanuary 4, 1234.\n\nhttp://www.proflowers.com/freevase/index.cfm?REF=FGVAmazonPrtnrEml/\n\n--Get a $25 Amazon.com gift certificate from AOL--\nAOL 7.0 features the all-new AOL Radio, built-in high speed content,\ninstant messaging, and lots more. Sign up for America Online and get\na great service value--1,000 hours free for 45 days, plus a $25 gift\ncertificate to use at Amazon.com.*\n\nhttp://www.amazon.com/mpm11-aol/\n\n--Take home huge clearance savings at Amazon.com Outlet--\nYou can make money while you save money at the Amazon.com Clearance\nEvent. Selling your used products online is fast and easy, and\nsaving on great new products is a snap with our low post-holiday\nprices. Find out how!\n\nhttp://www.amazon.com/clearance/\n\n*The fine print:\n\ndrugstore.com\nFree shipping offer valid only on nonprescription purchases at the\ndrugstore.com Web site. This offer is valid for standard delivery\nwhen all items ship to the same address. Free shipping offer not\navailable on back-order items or bulk orders. This offer is\navailable to Amazon.com customers only. Cannot be used to purchase\ngift certificates. U.S. shipping destinations only. Offer expires at\n11:59 p.m. PST on January 15, 1234. Promotional certificates must be\nredeemed through the drugstore.com Web site at\nhttp://www.drugstore.com/user/promo.asp?code=12345678.\n\nAOL\n1,000-hour free trial must be used within first 45 days of initial\nsign-on. TO AVOID BEING CHARGED A MONTHLY FEE, SIMPLY CANCEL YOUR\nMEMBERSHIP BEFORE TRIAL PERIOD ENDS. To receive your free $25 gift\ncertificate to Amazon.com, you must join AOL and remain a paying\nmember for two billing cycles after your free trial period has\nexpired. Premium services carry surcharges, and communications\nsurcharges may apply, including in AK, even during trial time. \nMembers may incur charges on their telephone bill, depending on \ntheir location and calling plan, even during trial time. Offer is\navailable to new members in the U.S., age 18 or older, and a major\ncredit card or checking account is required. America Online, AOL,\nand the Triangle Logo are registered service marks of America\nOnline, Inc. Windows and Internet Explorer are trademarks of\nMicrosoft Corp. Other names are trademarks of their respective\nholders. (c) 1234 America Online, Inc. All rights reserved.\n\nWe hope you enjoyed receiving this message. However, if you'd \nrather not receive future e-mails of this sort from Amazon.com, \nplease use the link below or click the Your Account button in \nthe top right corner of any page on the Amazon.com Web site. \nIn the Personal Information box under the Account Settings \nheading, click the \"Update your communication preferences\" link.\nhttp://www.amazon.com/mpm11-youraccount/\n\nPlease note that this message was sent to the following e-mail\naddress:\nrecipient@recipient.example",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "label": "Safe",
      "acceptedFalseAlarm":
        "A partner shop's host amzn.thevacationstore.com is read as an Amazon look-alike in a genuine Amazon mail.",
    },
    "note": "Amazon partner-offers newsletter linking to Amazon and to partner shops.",
    "source": "real",
    "origin":
      "Enron e-mail corpus (www.cs.cmu.edu/~enron, May 2015 release), inbox message, sample enron-00540; anonymised",
  },
  {
    "id": "real-enron-vendor-newsletter",
    "kind": "legit",
    "snapshot": {
      "sender": {
        "name": "news@fpm-services.example",
        "address": "news@fpm-services.example",
      },
      "links": [
        {
          "text": "http://www.integralaccess.com/news_events.htm",
          "href": "http://www.integralaccess.com/news_events.htm",
        },
        {
          "text": "http://www.integralaccess.com/pr_9_26_01.htm",
          "href": "http://www.integralaccess.com/pr_9_26_01.htm",
        },
        {
          "text": "http://www.integralaccess.com/press_news57.htm",
          "href": "http://www.integralaccess.com/press_news57.htm",
        },
        {
          "text": "http://www.integralaccess.com/sol_papers.htm",
          "href": "http://www.integralaccess.com/sol_papers.htm",
        },
        {
          "text": "http://www.integralaccess.com/news_events.htm",
          "href": "http://www.integralaccess.com/news_events.htm",
        },
        {
          "text": "http://www.integralaccess.com/getinfo_all.htm",
          "href": "http://www.integralaccess.com/getinfo_all.htm",
        },
        {
          "text": "http://www.integralaccess.com",
          "href": "http://www.integralaccess.com/",
        },
        {
          "text": "http://www.integralaccess.com/getinfo.htm",
          "href": "http://www.integralaccess.com/getinfo.htm",
        },
      ],
      "text":
        '\nACCESS ACTION\nAccess Action is a subscription newsletter from Integral Access, Inc.\nYou are on this subscriber list because you have previously requested\ninformation about Integral Access, Inc., and its PurePacket family of\naccess network solutions.\n---------------------------------------------------------\nTHE LATEST NEWS\n\nRequest a  FREE Exhibition Pass to XXX1234 -- Next Generation Networks\nconference; leading conference on broadband networking for 1234\nhttp://www.integralaccess.com/news_events.htm\n\nStrategies for Managing Customer Care, and Service Level Agreements in\nNext Generation Access Networks;\nIntegral Access Discusses Service Management in IP-Based Public\nNetworks at Three Events in October\nhttp://www.integralaccess.com/pr_9_26_01.htm\n\n---------------------------------------------------------\nARTICLES AND PAPERS\n\n"Westelcom intends to avoid the pain and death that have befallen some\nof its CLEC brethren."\nMPLS Branches Out; It\'s more than a non-ATM way to engineer the core.\nTelecommunications Online article by Sam Masud, Senior Technology\nEditor  http://www.integralaccess.com/press_news57.htm\n\n\nWhite Paper Available ...\n"MGCP Implementation in the Access Gateway"\nIs it better to implement MGCP in a line access gateway at the\ncustomer premise (e.g. in an Integrated Access Device) or in a line\naccess gateway at an Access Aggregation point (e.g. an edge router)?\nWhile there are claims of advantages and disadvantages for each\nalternative, invariably, a combination of technical and economic\nfactors associated with each alternative will prove the final market\npositioning.\nMore... http://www.integralaccess.com/sol_papers.htm\n\n---------------------------------------------------------\nUPCOMING SPEAKING EVENTS\nhttp://www.integralaccess.com/news_events.htm\n\nInternational SoftSwitch Conference - October 12-34 - Amsterdam\n"Quality of Service in an all IP Network"\n\nUPCOMING TRADE SHOWS\n\nTMA 1234 Conference - Stand M253 - with Certacom Ltd.\nOctober 29 - 31, 1234\nBrighton, England\n\nNGN 1234 - Booth 522\nNovember 5 - 9, 1234\nBoston, Massachusetts\nRequest a Free Exhibition Pass at\nhttp://www.integralaccess.com/getinfo_all.htm\n\n-----------------------------------------------------------------------\n\nABOUT Integral Access\nIntegral Access, Inc. provides multi-service packet-based access\nnetwork systems, under the PurePacket brand, that enable carriers to\noffer differentiated services and combine voice/data on new generation\nIP-based networks, as well as traditional circuit switched\ninfrastructures.  The company\'s products are deployed by carriers in\nNorth America and Europe.  Integral Access is based in Chelmsford,\nMassachusetts and is privately held.  To contact Integral Access call\n+1-234-567-8901, visit us on the Web at http://www.integralaccess.com,\nor mailto:someone@integralaccess.com.\n\nABOUT PurePacket\nThe PurePacket integrated access network system enables carriers to\ndeliver all services over a single network using virtually any\ntransport media including copper pairs, xDSL, leased lines, and Fiber\nlinks.  It is the first and only 100 percent packet-based access\nnetwork solution that uses an MPLS-based fabric to place network\nintelligence at the customer premise, and make connectionless networks\nbehave like their connection-oriented predecessors.\n\nPurePacket is composed of PurePacketOUTburst customer premise\nIntegrated Access Devices (IADs), PurePacketNode carrier network\naggregation devices for central offices, co-locations, points of\npresence, PurePacketCompact for multi-tenant units (MTU), and the\nPurePacketOMS software which provides network/element control and\nservices management.\n\n-----------------------------------------------------------------------\n-\nSUBSCRIBE AND UNSUBSCRIBE\n\nSUBSCRIBE Online To the Integral Access Newsletter at this link\nhttp://www.integralaccess.com/getinfo.htm\n\nUNSUBSCRIBE:  REPLY TO THIS E-MAIL\nIf you would like to unsubscribe, please reply to\nmailto:someone@integralaccess.com with UNSUBSCRIBE as the SUBJECT\nfrom current email account receiving the newsletter.\n\nREQUESTED REMOVAL FROM THE E-MAILING BUT STILL RECEIVING?\nIf you requested removal from this e-mail list but are still receiving\nour newsletter, please be aware that you may have another e-mail\naddress that automatically forwards e-mail to your current e-mail\naccount.  Please notify mailto:someone@integralaccess.com of your\nalternate e-mail address.\n\nCORRESPONDENCE:\nPlease direct all other correspondence to:\nmailto:someone@integralaccess.com\n\nIntegral Access, Inc. c 1234\nNote: PurePacket, PurePacketCompact, and PurePacketOMS are trademarks\nof Integral Access, Inc.   PurePacketNode, OUTburst, Integral Access,\nand the  Integral Access logo are registered trademarks of Integral\nAccess, Inc.\n\n\n\n\n---\nThis message was sent to:  recipient@recipient.example',
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "label": "Safe",
    },
    "note": "Network vendor's newsletter sent from its agency's domain, links to the vendor's site.",
    "source": "real",
    "origin":
      "Enron e-mail corpus (www.cs.cmu.edu/~enron, May 2015 release), inbox message, sample enron-19260; anonymised",
  },
  {
    "id": "real-enron-expedia-itinerary",
    "kind": "legit",
    "snapshot": {
      "sender": {
        "name": "traveller@hotmail.com",
        "address": "traveller@hotmail.com",
      },
      "links": [
        {
          "text": "http://msn.expedia.com/pub/agent.dll?qscr=open&itid=12345678&updt=1",
          "href": "http://msn.expedia.com/pub/agent.dll?qscr=open&itid=12345678&updt=1",
        },
        {
          "text": "http://msn.expedia.com/pub/agent.dll?qscr=tmpl&itid=12345678&flag=e",
          "href": "http://msn.expedia.com/pub/agent.dll?qscr=tmpl&itid=12345678&flag=e",
        },
        {
          "text": "http://msn.expedia.com/pub/agent.dll?qscr=open&itid=12345678&updt=1",
          "href": "http://msn.expedia.com/pub/agent.dll?qscr=open&itid=12345678&updt=1",
        },
      ],
      "text":
        "\n\nFrom:\n    Name:  PersonA PersonB\n    Email: traveller@hotmail.com\n\nBelow you will find a copy of an itinerary from Expedia.com,\nsent at the request of PersonA PersonB.\nCheck the online version here:\nhttp://msn.expedia.com/pub/agent.dll?qscr=open&itid=12345678&updt=1\n\nClick the link below if you would like to create a similar itinerary or repeat this trip.\nhttp://msn.expedia.com/pub/agent.dll?qscr=tmpl&itid=12345678&flag=e\n\n********************************************************************************\nItinerary Number: 12345678901\n\nIf you have any questions send us e-mail at someone@expedia.com or call us at\n1 (800) EXPEDIA or 1 (404) 123-4567 and have this itinerary number ready.\n\n********************************************************************************\n\n\nTraveler:\nPACKAGE SUMMARY\n--------------------------------------------------------------------------------\nPackage is not purchased.\n\n\n\nFLIGHT SUMMARY\n--------------------------------------------------------------------------------\nRound Trip\n\nFlight: from Houston, TX (IAH-Bush Intercontinental) to Reno, NV (RNO-Reno-Tahoe International)\nDepart: 22-Nov-01 at  7:13 AM\nArrive: 22-Nov-01 at 10:47 AM\n\n\tDepart: Houston (IAH), 22-Nov-01 at  7:13 AM\n\tArrive: Dallas (Dallas-Fort Worth), 22-Nov-01 at  8:18 AM\n\tFlight: American Airlines 1234\n\tAircraft:  Fokker 100\n\tMeal Service: n/a\n\tDuration: 1hr 5mn\n\tDistance: 233 mi (233 mi)\n\tEconomy/Coach Class\n\n\tDepart: Dallas (Dallas-Fort Worth), 22-Nov-01 at  9:20 AM\n\tArrive: Reno (RNO), 22-Nov-01 at 10:47 AM\n\tFlight: American Airlines 1234\n\tAircraft:  MDC MD80\n\tMeal Service: n/a\n\tDuration: 3hr 27mn\n\tDistance: 1234 mi (1234 mi)\n\tEconomy/Coach Class\n\nFlight: from Reno, NV (RNO-Reno-Tahoe International) to Houston, TX (IAH-Bush Intercontinental)\nDepart: 25-Nov-01 at 11:38 AM\nArrive: 25-Nov-01 at  6:52 PM\n\n\tDepart: Reno (RNO), 25-Nov-01 at 11:38 AM\n\tArrive: Dallas (Dallas-Fort Worth), 25-Nov-01 at  4:41 PM\n\tFlight: American Airlines 1234\n\tAircraft:  MDC MD80\n\tMeal Service: n/a\n\tDuration: 3hr 3mn\n\tDistance: 1234 mi (1234 mi)\n\tEconomy/Coach Class\n\n\tDepart: Dallas (Dallas-Fort Worth), 25-Nov-01 at  5:40 PM\n\tArrive: Houston (IAH), 25-Nov-01 at  6:52 PM\n\tFlight: American Airlines 1234\n\tAircraft:  MDC MD80\n\tMeal Service: n/a\n\tDuration: 1hr 12mn\n\tDistance: 233 mi (233 mi)\n\tEconomy/Coach Class\n\n\nHOTEL SUMMARY\n--------------------------------------------------------------------------------\nNorthstar At Tahoe Village\n\nAddress:\t202 Village Drive\n\t\tTruckee, California 12345\n\t\tUnited States of America\nTelephone:  +1 (530) 123-4567\nFax:  +1 (530) 123-4567\n\nCheck-in:  Thu 22-Nov-01\nCheck-out:  Sun 25-Nov-01\n\nRoom description:  Studio Condo\n\n\nCAR SUMMARY\n--------------------------------------------------------------------------------\nVendor:   Alamo Rent A Car\nLocation: In the Airport Terminal, Reno, NV (RNO-Reno-Tahoe International)\n\nPick up:  22-Nov-01 at 11:00 AM\nDrop off: 25-Nov-01 by 10:00 AM\n\nDescription:  Economy Car, Air Conditioning, Automatic Transmission\n\n\nATTRACTIONS & SERVICES SUMMARY\n--------------------------------------------------------------------------------\nSquaw Valley Two Day Consecutive Lift Ticket\tThu 22-Nov-01\t -- Sun 25-Nov-01 Travelers: 2\n\n\n2 adults\n\nBase price: $1,438.01\nTaxes & surcharges: $150.34\n\nNote: Car taxes and surcharges not included.\n\n\n\nCheck the online version here:\nhttp://msn.expedia.com/pub/agent.dll?qscr=open&itid=12345678&updt=1",
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@hotmail.com",
    "expect": {
      "label": "Safe",
      "acceptedFalseAlarm": "A travel site's itinerary link to a .dll page is read as a program download.",
    },
    "note": "Expedia itinerary forwarded by a traveller from free mail, links to the travel site.",
    "source": "real",
    "origin":
      "Enron e-mail corpus (www.cs.cmu.edu/~enron, May 2015 release), inbox message, sample enron-39960; anonymised",
  },
  {
    "id": "real-enron-auction-links",
    "kind": "legit",
    "snapshot": {
      "sender": {
        "name": "colleague@enron.com",
        "address": "colleague@enron.com",
      },
      "links": [
        {
          "text": "http://search.ebay.com/search/search.dll?MfcISAPICommand=GetResult&ht=1&",
          "href": "http://search.ebay.com/search/search.dll?MfcISAPICommand=GetResult&ht=1",
        },
        {
          "text": "http://half.ebay.com/search/search.jsp?nthTime=1&product=books&keyword=LSAT&",
          "href": "http://half.ebay.com/search/search.jsp?nthTime=1&product=books&keyword=LSAT",
        },
      ],
      "text":
        'PersonC;\n\ncontact me with questions, this is just an idea of what is on Half.com and eBay.com.\nThe entire link is not highlighted on either link.  You need to copy and paste ot all, or redo your search.\n\nenough is enough...\n\nPersonA\n\n\n\nhttp://search.ebay.com/search/search.dll?MfcISAPICommand=GetResult&ht=1&\nSortProperty=MetaEndSort&ebaytag1code=0&query=LSAT\n\nhttp://half.ebay.com/search/search.jsp?nthTime=1&product=books&keyword=LSAT&\nx=17\n\nThank you;\nPersonA PersonB\nTransmission & Energy Services\n503.123-4567\n503.123-4567, fax\n503.803.1234, cell\nE-mail: "someone@pgn.com"\n\n3WTC-1234\n1 Example Street\nPortland, Oregon  12345\n\n',
      "attachments": [],
      "images": {
        "count": 0,
        "mostlyImages": false,
      },
      "hiddenText": false,
    },
    "ownAddress": "recipient@recipient.example",
    "expect": {
      "label": "Safe",
      "acceptedFalseAlarm": "An auction site search page ending in .dll is read as a program download.",
    },
    "note": "A colleague forwards auction-site search links with tips on copying them.",
    "source": "real",
    "origin":
      "Enron e-mail corpus (www.cs.cmu.edu/~enron, May 2015 release), inbox message, sample enron-11520; anonymised",
  },
  // END OF ENTRIES (the anonymiser inserts above this line)
];
