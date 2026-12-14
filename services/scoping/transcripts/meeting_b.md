# Meeting B: Indore Shaadi Vendors, checkout and payments

- Project: P-002
- Date: 2026-11-26, 16:00 IST, Zoom
- Client: Sanjay Gupta (owner), Pallavi Jain (accounts, part-time)
- Agency: Arjun Mehra (account lead, Pixelmint Studio), Meera Iyer (Brilliant Directories developer, Pixelmint Studio)

---

[00:00] Arjun: Hello Sanjay ji. Pallavi, welcome.

[00:03] Sanjay: Namaste Arjun. Pallavi handles our accounts, so I asked her to join, she'll catch things I miss.

[00:09] Pallavi: Hi everyone.

[00:11] Meera: Hi! Sanjay ji, how was the wedding season so far? Must be peak for you.

[00:15] Sanjay: Peak hai. November-December, every vendor is busy, nobody has time to renew their listing, and then in January they all call me saying "why is my listing gone". Which is actually one of the problems.

[00:28] Arjun: Okay, let's start there then. Tell us what's going on with payments and checkout.

[00:33] Sanjay: So vendors, caterers, decorators, photographers, mehendi artists, they buy a listing plan on our site. Silver for 3,000 a year, Gold for 7,500. Right now payment is through PayPal, because that's what was set up at the start.

[00:47] Pallavi: And PayPal is a headache. Half the vendors don't have PayPal. They message me and I send them a UPI QR on WhatsApp, then I manually activate their plan. Last month I did around sixty manual activations.

[00:59] Arjun: Sixty manual. Okay, that's a lot of your time.

[01:02] Pallavi: It's most of my time. And then reconciling, matching UPI screenshots with names, it's a mess.

[01:08] Sanjay: So the main thing is, we want Razorpay. UPI, cards, netbanking, all in one. Vendors know Razorpay, they trust it.

[01:16] Meera: Okay. Before we go deeper, I have to be upfront: I'm not sure Razorpay is one of the gateways Brilliant Directories supports out of the box. I know Stripe and PayPal are there and a few US ones. I'll need to check whether Razorpay is supported natively or whether it needs a custom integration.

[01:33] Sanjay: What's the difference for us?

[01:35] Meera: If it's native, it's mostly configuration, quick. If it's not, we'd need to build a flow where the vendor pays on Razorpay and then a webhook tells the site to activate the plan. That's more work and more things that can break.

[01:49] Arjun: And there's the renewals question. Pallavi, are these plans auto-renewing?

[01:54] Pallavi: They're supposed to be, but with PayPal most of them aren't set up for auto-renew anyway. Most renew manually.

[02:00] Arjun: Do you want auto-renewal with Razorpay?

[02:03] Sanjay: Ideally yes. But I've heard for Indian cards there's some RBI rule, every time there's an OTP?

[02:09] Meera: There are e-mandate rules for recurring payments on Indian cards, yes. Razorpay has a subscriptions product that handles mandates, but whether that works with Brilliant Directories' membership renewals, I genuinely don't know. That's an open question I need to check with both sides.

[02:25] Sanjay: Okay. What if we skip auto-renewal and just send reminders?

[02:29] Arjun: That's a simpler fallback. Renewal reminder emails and WhatsApp messages with a payment link. The vendor pays, plan extends.

[02:36] Pallavi: Honestly, that's what I do manually now. If it's automated, I'm happy.

[02:40] Arjun: Okay. So, payment gateway: Razorpay, with UPI, cards, netbanking. Auto-renewal is a maybe depending on what's supported, fallback is reminder plus pay link. Now checkout itself. What do you want changed?

[02:54] Pallavi: GST. Right now the invoice doesn't have the vendor's GSTIN or business name. Many of our vendors are registered businesses and they need a proper tax invoice to claim input credit. They keep emailing me for it.

[03:07] Meera: So on checkout, optional fields for business name and GSTIN, and those flow into the invoice.

[03:12] Pallavi: Yes. And the invoice should show our GSTIN, HSN or SAC code, CGST SGST split if they're in MP, IGST if they're outside. We have vendors from Bhopal and Ujjain but also some from Jaipur and Ahmedabad.

[03:26] Arjun: That's a proper GST invoice. Meera, does BD's invoice handle that?

[03:31] Meera: The built-in invoice is pretty basic as far as I remember, and it's built around a single tax line. CGST-SGST versus IGST split based on state, I doubt that's built in. We may need to generate the invoice ourselves or use Razorpay's invoicing, if we go with Razorpay. Another open question.

[03:48] Pallavi: Razorpay does invoices? I didn't know.

[03:51] Meera: They have an invoices feature, yes. Whether it fits how you want to number them, we'd have to check. Do you have an invoice numbering format your CA wants?

[03:59] Pallavi: Our CA wants it continuous per financial year. ISV slash 26-27 slash 001, like that.

[04:05] Meera: Okay, I'll note that.

[04:07] Sanjay: Also, prices should show including GST. Right now it shows 3,000 and then at the end it says 3,540, and vendors feel cheated. They call me "Sanjay bhai, hidden charges?"

[04:19] Arjun: So show the GST-inclusive price upfront, or at least "3,000 plus GST" clearly on the plan page.

[04:25] Sanjay: Inclusive is better. Show 3,540. Actually, let me think. Our competitors show plus GST. If we show 3,540 we look more expensive.

[04:34] Pallavi: But then the complaints.

[04:36] Sanjay: Hmm. Okay, show "₹3,000 + GST" on the plan page, very clearly, and the full amount before they click pay. Not a surprise at the end.

[04:45] Arjun: Got it. Clear "+ GST" on the plans page, full breakdown before payment.

[04:50] Sanjay: And coupons. During Diwali I wanted to give 20 percent off for new vendors and I couldn't do it without asking you guys.

[04:57] Meera: Coupons I think BD does support for membership plans. I'll confirm. If it does, that's a settings thing, you can create them yourself.

[05:05] Sanjay: Wonderful. I didn't know.

[05:07] Arjun: But coupon plus Razorpay plus GST invoice, those need to work together. If the coupon is applied on our side, the Razorpay amount and the invoice need to reflect it.

[05:16] Meera: Right, that's why it matters whether Razorpay is native or custom. If custom, we have to pass the discounted amount ourselves.

[05:23] Arjun: Okay. Next area, notifications. Sanjay ji, you mentioned this in the email.

[05:28] Sanjay: Yes. When a vendor pays, I want: vendor gets a confirmation, with invoice. I get a message. Pallavi gets a message. Right now nobody gets anything except a PayPal email.

[05:39] Pallavi: And when payment fails, I want to know. Right now a vendor says "I paid" and I don't know if it failed or what.

[05:46] Arjun: Email or WhatsApp?

[05:48] Sanjay: Vendor, both email and WhatsApp. For us internally, WhatsApp is fine, or email, either.

[05:54] Meera: For WhatsApp, do you have WhatsApp Business API set up? Not the app, the API through a provider.

[05:59] Sanjay: We have the WhatsApp Business app on my phone. The API, no. Someone from a provider called me, Pallavi, what was the name?

[06:07] Pallavi: There were two. I'll find the names. One was charging per message, one had a monthly plan.

[06:13] Meera: Okay, so that's an external dependency. To send automated WhatsApp messages you'll need an approved Business API account with a provider, and the message templates approved by Meta. That takes a few days to a couple of weeks depending on the provider. You'll need to sign up with them, we can't do it on your behalf because it needs your business documents.

[06:32] Sanjay: Okay. What do you need from us exactly?

[06:35] Meera: Pick a provider, get the account approved, and share the API access with us. We'll write the message templates with you, then you submit them.

[06:43] Arjun: And the same for Razorpay. Do you already have a Razorpay account?

[06:47] Pallavi: We have one for the shop, it's KYC done. But it's under Gupta Decorators, that's Sanjay ji's other business. Not under Indore Shaadi Vendors.

[06:57] Sanjay: Yes, the directory is a separate firm. We'll need a new account, I think.

[07:02] Meera: That's a question for your CA, not us. But yes, if payments should go to the directory firm, the Razorpay account should be in that firm's name with its own KYC. That can take a week or so.

[07:13] Arjun: So two external dependencies on your side: Razorpay account for the directory firm, with KYC, and a WhatsApp Business API provider with approved templates. Both need to be ready before we can go live, ideally before we start testing.

[07:26] Sanjay: Understood. Pallavi, can you take this?

[07:29] Pallavi: Yes, I'll start Monday.

[07:31] Arjun: Okay, renewals. You said vendors' listings disappear and they're surprised.

[07:36] Sanjay: Yes. I want reminders: 30 days before, 7 days before, on the day, and maybe 3 days after as a last chance. With a link to pay.

[07:45] Meera: Email reminders are configurable I think, the timing at least. WhatsApp would go through the provider. And the "link to pay" depends on the gateway again.

[07:54] Sanjay: Everything depends on the gateway, ha.

[07:56] Meera: Honestly, yes. It's the first thing I'll check after this call.

[08:00] Arjun: And a grace period? Should the listing stay live for a few days after expiry?

[08:04] Sanjay: Yes, 7 days grace. Then hide it.

[08:07] Pallavi: Not delete. Hide. If they pay later, everything should come back. Photos, reviews, everything.

[08:12] Meera: Yes, downgrading or expiring a plan doesn't delete the member's data, the listing just stops showing. I'll double-check how reviews behave though.

[08:20] Arjun: Okay. Anything else on checkout?

[08:23] Sanjay: Hmm. One thing. Can vendors pay for 2 years at once with a small discount?

[08:28] Meera: That could just be another plan, "Gold 2-year". Not a big deal.

[08:32] Sanjay: Okay, do that.

[08:34] Pallavi: And refunds. If someone pays by mistake, how do I refund?

[08:38] Meera: That'll be from the Razorpay dashboard, and then you'd adjust the plan on the site. We can write you a short guide.

[08:45] Pallavi: A guide would be good. A video even better.

[08:48] Arjun: We'll do a short screen recording. Okay, let me also ask, the old PayPal. Do we keep it as an option for vendors outside India?

[08:56] Sanjay: We have maybe two or three NRI clients, a couple in Dubai who list for destination weddings. Keep PayPal for them? Pallavi?

[09:04] Pallavi: If it doesn't make things confusing, keep. If it's extra work, remove.

[09:09] Meera: Running two gateways means checkout has to offer a choice, and renewals have to remember which one. It's not huge but it's not nothing. Let me check if BD even allows two active gateways for memberships.

[09:21] Arjun: So that's another open question. Keep PayPal alongside Razorpay, yes or no, depending on what the platform allows.

[09:28] Sanjay: Fine.

[09:30] Arjun: Budget and timeline. What are you thinking?

[09:33] Sanjay: Timeline, I want this before the next wedding season. Practically, before April, because April-May is when vendors renew for the season starting in... well, the Hindu calendar decides, but roughly.

[09:44] Arjun: April. And budget?

[09:46] Sanjay: I don't know what this costs. You tell me. But I'm a small business, Arjun.

[09:50] Arjun: Understood. Once Meera confirms the gateway situation, the estimate will be a lot clearer. If Razorpay is native, this is a smaller job. If it's custom, it's bigger. I don't want to give you a number now and then change it.

[10:03] Sanjay: Okay, fair.

[10:05] Arjun: Let me read back. Payment gateway: move from PayPal to Razorpay, UPI, cards, netbanking. Auto-renew if supported, otherwise reminder with pay link. PayPal possibly kept for overseas vendors. Checkout: optional business name and GSTIN, "+ GST" shown clearly on plans page, full breakdown before payment, coupons, and a two-year plan. Invoices: proper GST invoice with CGST-SGST or IGST split, your continuous numbering. Notifications: on payment success, to vendor by email and WhatsApp with invoice, and to you and Pallavi. On payment failure, to Pallavi. Renewals: reminders at 30, 7, 0 and plus-3 days, 7-day grace, then hide, not delete. Plus a refund guide video for Pallavi.

[10:48] Pallavi: That's everything I wanted.

[10:50] Sanjay: Yes.

[10:51] Arjun: Open questions on our side: one, Razorpay native or custom in Brilliant Directories. Two, whether Razorpay subscriptions or mandates can drive BD renewals. Three, can BD run two gateways together. Four, GST invoice, BD's own, Razorpay's, or custom. Five, coupons supported on membership plans. On your side: Razorpay account for the directory firm, WhatsApp API provider, and your CA on invoice format.

[11:17] Sanjay: When will you come back?

[11:19] Arjun: Meera will check the gateway questions this week. I'll send the scope and estimate after that, say by next Wednesday.

[11:26] Sanjay: Okay. Thank you both. Pallavi, anything?

[11:29] Pallavi: No. Just, please make it so I don't have to look at UPI screenshots anymore.

[11:33] Meera: [laughs] That's the goal.

[11:35] Arjun: Thanks Sanjay ji, thanks Pallavi. Talk soon.
