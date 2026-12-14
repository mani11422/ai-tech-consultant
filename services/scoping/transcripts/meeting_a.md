# Meeting A: Pune Tuition Finder, search and mobile

- Project: P-001
- Date: 2026-11-24, 11:00 IST, Google Meet
- Client: Sneha Kulkarni (founder), Rahul Deshpande (co-founder, operations)
- Agency: Arjun Mehra (account lead, Pixelmint Studio), Meera Iyer (Brilliant Directories developer, Pixelmint Studio)

---

[00:00] Arjun: Hi Sneha, hi Rahul. Can you hear me okay?

[00:04] Sneha: Yes, yes, loud and clear. Rahul is joining from his phone, he's in the car.

[00:09] Rahul: Hello hello. I'm parked, don't worry. Just the network is a bit patchy near Baner, so if I go quiet, that's why.

[00:16] Arjun: No problem. Meera's here too, she'll be doing most of the actual build.

[00:20] Meera: Hi both. Nice to finally meet properly, I've only seen your names on tickets so far.

[00:25] Sneha: Ha, yes, mostly complaint tickets. Sorry about that.

[00:28] Meera: No no, the spam email one was a fun one actually. Glad it's sorted.

[00:33] Arjun: So, how's the season going? I saw a lot of new signups last month.

[00:37] Sneha: It's been crazy. October-November is when parents panic about board exams, so tutors are signing up, parents are searching, and my phone doesn't stop. Which is good, but it's also why we wanted this call. The site is not keeping up.

[00:52] Rahul: And Diwali in the middle, so everyone disappeared for a week and then came back together.

[00:57] Arjun: Did you guys get any break at all?

[01:00] Sneha: Two days in Kolhapur at my in-laws. Ate too much, slept, came back. That's the break.

[01:06] Arjun: That's more than I got. Okay. So let's start from your side. What's not working, in your words? Don't worry about solutions yet.

[01:14] Sneha: Okay. Main thing is search. Parents come to the site, they type something like "maths tuition Kothrud" and either they get nothing, or they get every maths tutor in Pune. There's no in between. And then on mobile, which is like eighty percent of our traffic, it's even worse because the filters are somewhere at the bottom and nobody scrolls there.

[01:36] Rahul: My mother tried it. She's sixty-two. She gave up after two minutes. That's my test.

[01:41] Meera: That's actually a very good test.

[01:44] Sneha: Second thing, parents want to filter by board. CBSE, ICSE, State Board, and now IB and IGCSE also for the international schools in Hinjewadi and Kharadi side. Right now we just have subject as a category and the tutor writes the board in their description. So you can't filter.

[02:03] Arjun: Got it. Subject is a category today, board is free text.

[02:07] Sneha: Correct. And then mode, online or home tuition or at the tutor's place. Post-COVID a lot of tutors do both.

[02:15] Meera: So a tutor can be multiple modes at once.

[02:18] Sneha: Yes, multiple.

[02:20] Rahul: And area. Pune is huge. Someone in Wakad is not going to send their kid to Hadapsar. So area filter is important. Right now it's... Meera, how does the location work currently?

[02:31] Meera: Right now it's the default location search. It uses the address the tutor enters and does a radius around what the parent types. The problem is half your tutors have entered only "Pune" as their city, no locality, so they either match everything or nothing depending on the radius.

[02:48] Rahul: Ah. That explains the nothing-or-everything thing.

[02:51] Meera: Partly, yes. Some of this we can fix without building anything. The radius default is set quite wide right now, and the results per page is ten. Those are both just settings. I'd also suggest making locality a required field on the tutor signup form, so new tutors can't skip it.

[03:08] Sneha: Wait, those are just settings? We could have changed that ourselves?

[03:12] Meera: The results per page and the radius, yes. The required field also, that's in the form settings. I'll send you exactly where. The board and mode filters are a bit more work because we need to add those as proper fields and then expose them in the search.

[03:27] Sneha: Okay, I'm feeling a bit stupid now, but okay.

[03:30] Arjun: Don't. Nobody reads admin settings for fun. That's why we're here.

[03:34] Arjun: So, so far I have: better search that gives sensible results, filters for subject, board, mode and area, and a mobile experience where filters are actually usable. Anything else on search?

[03:46] Sneha: Fees. Parents always ask fees first. Indian parents, you know. "Kitna lega?" before "how good is he".

[03:53] Rahul: Actually, I'm not sure about fees. Tutors don't like showing fees publicly. Many of them negotiate based on the student. If we force it, some of them might leave. I'd say skip the fees filter for now.

[04:06] Sneha: Hmm. Let's come back to that.

[04:09] Arjun: Sure, I'll mark it as open. How many tutors are we talking about? For search performance and also for data cleanup.

[04:16] Rahul: Around four hundred tutors.

[04:18] Arjun: Four hundred, okay.

[04:20] Meera: And do they all have the subject category filled?

[04:23] Sneha: Most. The newer ones definitely, the older ones I'm not sure.

[04:28] Arjun: Okay. Now, the second big area, mobile. When you say the mobile experience is bad, apart from filters, what else?

[04:36] Sneha: The tutor profile page on mobile is very long. The photo is huge, then a big description, then somewhere down is the phone number and the contact form. Parents want to call or WhatsApp. They don't want to fill a form.

[04:51] Rahul: Ninety percent of leads come on WhatsApp actually. The contact form gets maybe five a week and half of those are spam.

[04:58] Meera: So a sticky bar at the bottom on mobile, with Call and WhatsApp buttons, that would help a lot.

[05:04] Sneha: Yes! Exactly that. Like Swiggy has the cart thing at the bottom.

[05:09] Meera: Right. One question, do all tutors want their number public? Because that's a privacy thing.

[05:15] Sneha: The paid ones yes, that's actually the point of paying. The free ones, no, they only get the contact form.

[05:21] Arjun: So the Call and WhatsApp bar only shows for paid tutors.

[05:25] Sneha: Yes.

[05:26] Meera: That we can do by plan. The membership plan already controls whether the phone is visible, so we just tie the sticky bar to that same rule.

[05:34] Arjun: Okay. What about the search results page on mobile? The cards.

[05:39] Sneha: The cards are okay, but they don't show enough. Just name and photo and a line of description. I want subjects, area, and rating visible on the card so parents don't have to open each one.

[05:51] Meera: Reviews are on, right? I remember we enabled reviews last year.

[05:54] Sneha: Reviews are on but hardly anyone sees them because they're at the bottom of the profile.

[05:59] Meera: Okay, so star rating and count on the card, subjects as small tags, area. That's a card layout change. Doable.

[06:07] Rahul: Can we also have a "compare" thing? Like you tick three tutors and see them side by side. My cousin in Bangalore said some site does this for coaching classes. Parents love it.

[06:18] Arjun: Compare up to three tutors side by side. Okay, noting it. Meera, any thoughts?

[06:24] Meera: It's custom work, not a built-in feature as far as I know. Not huge, but not small either, because on mobile side-by-side for three is tight. We'd probably do a swipe view.

[06:36] Rahul: Fine, whatever works on phone.

[06:39] Arjun: Okay. Now let me ask the scary question. Was there anything else you had on your list before the call?

[06:45] Sneha: Ha. Yes. Okay, so, AI.

[06:48] Arjun: Okay.

[06:49] Sneha: Everybody is asking me "are you using AI". Our investor uncle asked me at a wedding. I don't even know what I want, honestly. I just feel like the site should have AI in it somewhere.

[07:00] Rahul: He means my uncle. Not a real investor. He gave us two lakh.

[07:04] Sneha: Which is real money, Rahul.

[07:06] Rahul: Which is real money. Sorry, uncle.

[07:09] Arjun: Okay, so let's not start from "AI", let's start from the problem. What is the parent struggling with that a smarter system could help with?

[07:17] Sneha: I think... parents don't know what to search for. Like, a parent with a Class 9 ICSE kid who is weak in algebra, they don't know if they need a "maths tutor" or "ICSE tutor" or "Class 9 tutor". They just know the kid is struggling.

[07:32] Meera: So instead of a search box, a few questions. Class, board, subject, area, online or not. And then we show matching tutors.

[07:40] Sneha: Yes. Something like that.

[07:42] Arjun: That's honestly not AI, that's a guided search. Like a little questionnaire. It works well, it's cheap, and it doesn't make things up.

[07:50] Sneha: Can we call it AI though?

[07:52] Arjun: You can call it "Smart Match" or something. I'd stay away from calling it AI if there's no AI in it. Parents and your uncle will both figure it out eventually.

[08:01] Rahul: Fair.

[08:02] Sneha: Okay. But is there any actual AI thing that makes sense? Or is it all hype?

[08:07] Meera: One thing that could actually be useful is helping tutors write their profiles. A lot of profiles are two lines, or all caps, or copy-pasted from somewhere. A tool that takes their rough notes and writes a decent profile, which they then edit. That's a real use.

[08:22] Sneha: Oh, that's nice. Half my tutors write "I AM TEACHING MATHS SINCE 15 YEARS RESULTS GUARANTEE". Nothing wrong with it but it doesn't look professional.

[08:32] Arjun: Let's put the profile writer as a maybe, phase two. Focus first on search and mobile. Okay?

[08:38] Sneha: Okay, phase two. But keep it on the list.

[08:41] Arjun: It's on the list.

[08:43] Rahul: What about a chatbot? Everyone has a chatbot.

[08:46] Arjun: What would the chatbot do that the guided search doesn't?

[08:50] Rahul: Answer questions? Like "what are your fees", "how do I register as a tutor".

[08:55] Sneha: Those questions come to me on WhatsApp anyway. And honestly I like talking to them.

[09:00] Arjun: Then I'd say no chatbot for now. A good FAQ page and a WhatsApp button covers it. We can revisit if the volume gets too much for you.

[09:08] Rahul: Okay, no chatbot. My uncle will be disappointed.

[09:11] Sneha: Your uncle is always disappointed.

[09:14] Arjun: [laughs] Okay. Let me read back what I have so far, then we talk money and dates.

[09:19] Arjun: One, search fixes using existing settings: results per page, default radius, and making locality required on signup. Two, new filters: subject, board, mode, area. Fees is open. Three, search result cards redesigned to show subjects, area and rating. Four, mobile: filters usable on phone, probably a filter button that opens a panel, and the sticky Call and WhatsApp bar for paid tutors. Five, compare up to three tutors. Six, guided search, the "Smart Match" questionnaire. Seven, phase two maybe: AI profile writer for tutors. Did I miss anything?

[09:56] Sneha: The tutor profile page on mobile, the long one. Make it shorter. Contact on top.

[10:02] Arjun: Right. Mobile profile layout. That goes with four. Anything else?

[10:07] Rahul: Speed. The site is slow on mobile data.

[10:10] Meera: Most of that is images. Tutors upload 5 MB photos from their phones. There's an image compression setting we can turn on, and we can resize the existing ones. That's mostly a settings and cleanup job.

[10:22] Rahul: Okay, good.

[10:24] Arjun: I'll add "page speed, image compression and cleanup" as a small item. Okay. Now, budget. What range were you thinking?

[10:31] Sneha: Honestly we haven't fixed a number. Rahul?

[10:34] Rahul: We discussed somewhere between one and a half and two and a half lakh. More than that we'd have to think. Less is obviously better.

[10:41] Arjun: One-fifty to two-fifty. Okay. That's helpful, thanks for being upfront. And is that including GST or excluding?

[10:47] Rahul: Uh. Excluding? Let's say excluding.

[10:50] Arjun: Okay, excluding. Dates. When do you need this live?

[10:54] Sneha: Before admissions season. That's March-April, when parents look for next year's tutors. So I'd say end of February, latest.

[11:02] Arjun: End of February. Is that hard or flexible?

[11:05] Sneha: Hard-ish. If it slips to first week of March, I'll live. If it goes to April, we miss the season.

[11:11] Arjun: Okay. "End of February, first week of March acceptable." And would you prefer everything at once or in pieces?

[11:18] Sneha: In pieces is fine if the important stuff comes first.

[11:21] Meera: Then I'd do settings and cleanup first, that's quick, maybe in the first week of December itself. Then filters and cards. Then mobile. Then compare and Smart Match last.

[11:32] Rahul: That makes sense.

[11:34] Meera: Can I ask a few data questions?

[11:36] Sneha: Go.

[11:37] Meera: For board, the list is CBSE, ICSE, State Board, IB, IGCSE. Anything else?

[11:43] Sneha: NIOS. Some tutors do NIOS students.

[11:46] Meera: Okay, NIOS. For mode: online, at student's home, at tutor's place. Anything else?

[11:52] Sneha: Group batch? Some tutors run small batches at their home. That's still "at tutor's place" I suppose.

[11:58] Meera: I'd keep it as three options for now, simpler for parents. And class level? Do you want filter by class? Class 1 to 12?

[12:05] Sneha: Oh, yes, that's important actually. A tutor for Class 3 is not the same as Class 12. Can we do ranges? Primary, middle, secondary, higher secondary?

[12:15] Meera: Ranges are better, yes. Primary one to five, middle six to eight, secondary nine-ten, higher secondary eleven-twelve. And maybe competitive exams separately? JEE, NEET?

[12:26] Rahul: JEE NEET is a different market. Those are coaching classes, not tutors. Let's not.

[12:31] Sneha: Some of our tutors do JEE maths though.

[12:34] Rahul: Some. Not enough to make a filter.

[12:37] Arjun: Let's leave competitive out for now. So class level as a filter, four ranges.

[12:42] Sneha: Okay.

[12:43] Meera: Last data question. For area, do you want a fixed list of localities, or keep the free-text location with radius?

[12:50] Rahul: Fixed list. Kothrud, Baner, Aundh, Wakad, Hinjewadi, Viman Nagar, Kharadi, Hadapsar, like that. Maybe thirty, forty areas.

[12:59] Meera: A fixed list is cleaner for filtering. But then tutors who teach in multiple areas need to pick multiple.

[13:05] Sneha: They should be able to pick up to three, say. Otherwise everyone will tick all forty.

[13:10] Meera: Up to three areas. Okay. And for online tutors, area doesn't matter.

[13:15] Sneha: Right, online should show regardless of area.

[13:18] Meera: Noted. That's a small logic thing in the search.

[13:21] Arjun: Okay. Meera, existing data. How do we get four hundred tutors' board, class and area filled in?

[13:27] Meera: Three options. One, we email them to update their profile, with a deadline. Two, Sneha's team fills it in from the descriptions. Three, we do a first pass from the descriptions and Sneha's team checks it.

[13:40] Sneha: Option three. My team is two people and they're already on the phone all day.

[13:45] Rahul: Actually, Sneha, it's not four hundred. Four hundred is the paid ones. Total listings including free is more like eleven-fifty, twelve hundred.

[13:53] Sneha: Oh, right, yes. Around twelve hundred total. Four hundred paid.

[13:57] Arjun: Okay, that's a big difference. Thanks for catching that. So the data cleanup is twelve hundred profiles, not four hundred.

[14:03] Meera: That changes the cleanup estimate. Do we need to clean the free ones too, or only paid?

[14:08] Sneha: Hmm. If free ones don't have filters filled, they won't show up in filtered searches, right?

[14:13] Meera: Right. They'll only show in unfiltered searches.

[14:16] Sneha: Honestly that's fine. That's an incentive to upgrade. Clean paid ones, email the free ones to update themselves.

[14:22] Rahul: I like that.

[14:24] Arjun: Okay, so: assisted cleanup for four hundred paid, email campaign to the roughly eight hundred free ones. Good.

[14:31] Sneha: Oh, and going back to fees. I spoke to two tutors last week about this. They said they're okay showing a range, like "₹500 to ₹800 per hour", just not an exact number. And honestly parents are asking for it every single day. Rahul, I know you said skip it, but I think we need it.

[14:47] Rahul: If it's a range and it's optional for the tutor, okay. I was worried about forcing exact fees.

[14:53] Sneha: Optional, range. Yes.

[14:55] Arjun: Okay, so fees filter is back in. Optional for tutors, shown as a range, and parents filter by range.

[15:02] Meera: Should tutors without fees show when a parent filters by fees?

[15:06] Sneha: No. If you filter by fees, you only see the ones who entered fees.

[15:10] Meera: Okay. Same incentive logic.

[15:13] Arjun: Good. I think that's most of it. Let me check the parking lot. Rahul, earlier you mentioned in the WhatsApp group something about Marathi?

[15:21] Rahul: Oh, the site in Marathi. No, forget that. That's a someday thing. Most parents are fine with English.

[15:27] Arjun: Okay, not in scope. Anything else from your side? Any worries?

[15:31] Sneha: Just that it shouldn't break the site in the middle of the season. Last time a plugin update broke the signup for a day.

[15:38] Meera: We'll build it on a staging copy first. You'll get a link to check everything before it goes live. Nothing changes on the live site until you say okay, apart from the settings changes, which I'll tell you about before I do them.

[15:50] Sneha: Thank you. That's all I want.

[15:53] Arjun: Okay. Next steps from our side: I'll send a written scope by Friday with the items, what's settings versus custom, an estimate range, and a proposed schedule. Meera will send the list of the settings changes separately so you can see what we're touching.

[16:07] Sneha: And from our side?

[16:09] Arjun: Three things. One, the final list of areas, the thirty or forty localities. Two, confirm the board list and class ranges. Three, think about whether you really want compare in the first release, because if budget is tight, that's the one I'd move.

[16:24] Rahul: We'll talk about compare. I like it but okay.

[16:27] Sneha: I'll send the area list by Wednesday.

[16:30] Arjun: Perfect. Anything else?

[16:32] Rahul: No, I need to go, I'm double parked now actually.

[16:35] Sneha: He's always double parked.

[16:37] Arjun: [laughs] Go go. Thanks both. Talk soon.

[16:40] Meera: Bye, thanks!

[16:41] Sneha: Bye!
