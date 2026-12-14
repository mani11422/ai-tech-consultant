# Meeting C: Pune Tuition Finder, scope follow-up

- Project: P-001 (follow-up to Meeting A, 2026-11-24)
- Date: 2026-12-01, 18:30 IST, Google Meet
- Client: Sneha Kulkarni (founder), Rahul Deshpande (co-founder, operations)
- Agency: Arjun Mehra (account lead, Pixelmint Studio), Meera Iyer (Brilliant Directories developer, Pixelmint Studio)

---

[00:00] Arjun: Hi both. Evening slot, sorry, the day got away from me.

[00:04] Sneha: No, evening is better actually. Mornings are calls with parents.

[00:08] Rahul: And I'm not in the car this time. Proper desk. Proper wifi.

[00:12] Meera: Big upgrade.

[00:14] Rahul: Big. I even have a cup of tea.

[00:17] Arjun: Okay. So you got the scope doc on Friday. I'd like to go through your comments, and then whatever's changed since last week. Sneha, you said on email there were "a few changes".

[00:28] Sneha: A few, yes. Don't panic.

[00:30] Arjun: I never panic. I just quietly update the estimate.

[00:34] Sneha: [laughs] Okay. First, the area list. I sent it Wednesday, thirty-five areas. Did you get it?

[00:40] Meera: Got it, thanks. Thirty-five is good. I noticed Pimpri and Chinchwad are separate, and PCMC is also there. Should PCMC be its own area or should we drop it?

[00:50] Rahul: Drop PCMC. People say Pimpri or Chinchwad or Akurdi, nobody says "I live in PCMC".

[00:56] Meera: Okay, thirty-four then.

[00:58] Sneha: Board list and class ranges, all fine as you wrote. NIOS included.

[01:03] Arjun: Good. Now the changes.

[01:05] Sneha: First one, we want one more filter. Language of teaching. Marathi, English, Hindi. A lot of State Board parents want the tutor to explain in Marathi, especially for science and maths. And some of the Hindi-speaking families in Wakad and Hinjewadi want Hindi.

[01:21] Meera: So "medium of instruction", multi-select. A tutor can teach in English and Marathi, for example.

[01:27] Sneha: Yes, multi-select.

[01:29] Rahul: This came from the calls. Last week we got maybe twenty parents asking "does he teach in Marathi". So it's real.

[01:36] Arjun: Makes sense. That's similar to the board filter, so it's not a big addition. Meera?

[01:41] Meera: It's the same pattern as board and mode. One more field, one more filter. The data cleanup gets one more column for the paid tutors, though. And for the free ones it's one more thing in the email asking them to update.

[01:53] Sneha: Fine.

[01:54] Arjun: Okay. Language filter, added. Next?

[01:57] Rahul: Compare. We talked about it, and we're dropping it.

[02:01] Arjun: Okay. Any particular reason? Just so I write it down properly.

[02:05] Rahul: Two reasons. One, you said it's the one you'd move if budget is tight. Two, I asked around, my cousin, actually, the one who told me about it. Turns out on that site nobody uses it. He looked at it once.

[02:17] Sneha: And on phone it'll be confusing. Parents will just call two tutors and decide.

[02:22] Arjun: Okay. Compare tutors, removed from scope. That does bring the estimate down a fair bit.

[02:27] Sneha: Good. Because the next thing will bring it up.

[02:31] Arjun: Go on.

[02:32] Sneha: Date. We booked a stall at the Pune School Fair. It's on twenty-first and twenty-second February at the Agriculture College ground. Lots of parents, lots of schools. We want to hand out flyers with a QR code. So the site has to be ready before that. Not end of February. Fifteenth February.

[02:51] Arjun: Fifteenth February. So two weeks earlier than we planned.

[02:54] Sneha: Yes. Sorry. The fair people only confirmed on Saturday.

[02:58] Meera: Is it everything by the fifteenth, or the parents' side by the fifteenth?

[03:02] Sneha: What do you mean?

[03:03] Meera: Parents at the fair will use search, filters, cards, the profile page and the WhatsApp bar. Smart Match would be nice for them too. But the tutor-side stuff, like the email to free tutors asking them to update, that can continue after.

[03:16] Rahul: So parent-facing things by the fifteenth. Tutor-facing can be after.

[03:20] Sneha: Smart Match by the fifteenth also. That's the thing we'll show at the stall. "Answer five questions, get your tutor."

[03:27] Arjun: Okay. So: all parent-facing items, including Smart Match, live by fifteenth February. Free-tutor email campaign and anything tutor-side can follow. Meera, is that possible?

[03:38] Meera: With compare gone, yes, it's possible. It's tighter. I'd want your feedback on staging fast, within two working days each time, otherwise we lose the buffer.

[03:47] Sneha: We can do that. I'll keep evenings free for checking.

[03:51] Arjun: And I'd say we freeze the scope after today. Any new thing after today goes after the fair.

[03:56] Sneha: Fair. Ha, "fair".

[03:58] Rahul: Bad joke.

[04:00] Arjun: Okay, one more thing on fees. Last week we said fees as a range, optional. Meera had a question about how parents filter.

[04:07] Meera: Yes. If each tutor types their own range, like five hundred to eight hundred, parents filtering by "under six hundred" gets messy. Is the tutor in or out? I'd suggest fixed brackets. Under 300 per hour, 300 to 600, 600 to 1,000, above 1,000. Tutor picks one or two brackets.

[04:25] Sneha: That's actually simpler for parents also. Yes, do brackets.

[04:29] Rahul: Can they pick two?

[04:31] Meera: Up to two, since some tutors charge differently for different classes.

[04:35] Rahul: Okay, up to two.

[04:37] Arjun: So fees filter changes from free range to fixed brackets, tutors choose up to two. Okay.

[04:43] Sneha: Last one. And Arjun, I know what you'll say, but let me ask.

[04:47] Arjun: I'm listening.

[04:48] Sneha: A lot of tutors asked if we have an app. They want an Android app where they get a notification when a parent views their profile, and they can update their profile from the app. Can you make an app? Play Store?

[04:59] Arjun: Okay. So, a native Android app for tutors.

[05:02] Sneha: Yes.

[05:03] Arjun: Honestly, that's a separate project. It's not a small add-on to what we're doing. A Play Store app needs its own design, development, testing on many phones, publishing, then updates every time Android changes something. And it'll need things from the site, like an API for profile updates and view notifications, that Brilliant Directories may or may not expose the way you'd want.

[05:23] Sneha: Hmm.

[05:24] Arjun: And it definitely can't be done by the fifteenth along with everything else.

[05:28] Rahul: I told her.

[05:29] Sneha: You told me it's expensive. You didn't tell me why.

[05:32] Meera: One thing that might cover part of it: the site on mobile can be saved to the home screen, it looks like an app icon. And profile view notifications, we could look at sending a weekly email or WhatsApp summary to paid tutors. "Your profile was viewed thirty times this week." That's not an app, but it's what they actually want to know.

[05:50] Sneha: Oh, that's nice. A weekly summary.

[05:53] Arjun: But to be clear, that's also not in this scope. Let's park both, the app and the weekly summary, and talk after the fair. I'll write the app down as out of scope for this project.

[06:02] Sneha: Okay. Out of scope. But I want to discuss the weekly summary in March.

[06:07] Arjun: Noted for March.

[06:09] Rahul: What about the AI profile writer? Still phase two?

[06:13] Arjun: Still phase two, nothing changed there. Unless you want to change it.

[06:17] Rahul: No, phase two is fine. After the fair.

[06:20] Arjun: Okay. Let me read back what's changed since last week, then I'll send a revised scope.

[06:25] Arjun: Added: language of teaching filter, Marathi, English, Hindi, multi-select. Removed: compare tutors. Modified: fees filter becomes fixed brackets, tutor picks up to two. Modified: deadline moves from end of February to fifteenth February for all parent-facing items including Smart Match, tutor-side items can follow after. Area list confirmed at thirty-four, PCMC dropped. Out of scope: Android app for tutors. Parked for March: weekly profile-view summary. Unchanged: AI profile writer stays phase two. Scope freeze after today.

[06:59] Sneha: Yes. That's all.

[07:01] Rahul: One small thing. The budget, last time we said one-fifty to two-fifty. With compare gone and the language filter added, where do we land?

[07:09] Arjun: I'll put it in the revised scope. Roughly, dropping compare saves more than the language filter adds, so it should come down a bit, not go up. But the earlier date means Meera has to block more of her time in January, so I need to check that before I give you a number.

[07:24] Rahul: Fair. I mean, okay. Not fair. I'll stop.

[07:28] Sneha: Please stop.

[07:30] Meera: For the tight timeline, can I ask, who on your side signs off on staging? Both of you or one?

[07:35] Sneha: Me. Rahul can comment, but I sign off.

[07:38] Rahul: Correct. She's the boss.

[07:40] Meera: Okay. I'll send staging links to Sneha, and copy Rahul.

[07:44] Arjun: And settings changes, the results per page, radius, required locality field. Meera did those on Thursday. Did you see any difference?

[07:52] Sneha: Yes! Already fewer "no results" complaints. One parent from Kothrud said it's better now. One person, but still.

[07:59] Meera: Good. That was the quick win.

[08:02] Arjun: Okay. Revised scope by Thursday. Meera will share the January plan with dates for staging reviews. Anything else?

[08:09] Sneha: No. Thank you both, really. Sorry for changing the date.

[08:13] Arjun: It happens. Better now than in February.

[08:16] Rahul: Bye guys.

[08:17] Meera: Bye! Enjoy your tea.

[08:19] Rahul: It's cold now.
