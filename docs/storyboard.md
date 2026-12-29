# Relay walkthrough

[Open Relay](https://relay-standby-639026421453.asia-south1.run.app) in a fresh browser profile. All names and events are fictional.

## Who gets the hall?

A club needs a room and two projectors for a screening. In the group chat, one volunteer confirms the room, another checks a spreadsheet for gear, and anyone looking at yesterday’s message sees the wrong availability. A cancelled reservation can sit empty while the next group waits for a reply.

1. Choose **Admin/Warden**. Seminar Hall 2 has an absent holder. Theatre Club is first on standby and needs three projectors. Film Club needs two. A third projector is already reserved.
2. Choose **Advance 10 minutes**. The holder misses check-in. Film gets the hall, P1 and P2 together. Theatre keeps its place. The simulation advances the same deadline logic used by the shared desk.
3. Switch to **Student B** for the confirmation. Open **Read-only status**. The original group link shows zero projectors free without exposing the booking or check-in code.
4. Return to the schedule and choose **Student A**. Request the Open Air Auditorium for Campus Premiere, 160 people, two hours and one camera. A pending request holds nothing.
5. Switch to **Admin/Warden** and approve. Read the desk code. As **Student A**, check in before the deadline. Return to the desk and verify camera C1 on issue and again on return. Return closes the loan. The reservation continues until cancellation or expiry.

## Check the rule independently

Reset with three projectors and advance ten minutes. Theatre now gets the complete booking. The only changed input is available inventory. A larger request can keep waiting under scarcity.

## Try separate devices

Create a shared desk on a fresh browser. Send one private pass to each student. They can request a court, study room, equipment or venue bundle. Add a third alias and show the warden view updating automatically after a request. Schedule a repair on a vacant court and watch the public availability change. Shared desks use elapsed time and have no simulated clock or role switch.

[Request path and transaction boundary](../CODE_QUALITY.md) · [Database race proof](database.md) · [Access limits](../SECURITY.md)
