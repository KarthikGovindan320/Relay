# Relay walkthrough

[Open Relay](https://relay-standby-639026421453.asia-south1.run.app) in a fresh browser profile. All names and events are fictional.

## “Are we still on for six?”

Film Club needs Seminar Hall 2 and two projectors. Eighty people are waiting. Monday’s Google Form receipt proves the organiser asked. WhatsApp says Debate Society booked the room, but nobody from Debate has arrived. Theatre asked for standby first. Can it use the hall? Only the equipment sheet tells you that Media Club still has projector P3.

## Who can use the hall?

1. Choose **Admin/Warden**. Both standby requests have approval. Theatre needs three projectors and Film needs two. Open **Read-only status** in another tab and leave it open.
2. Choose **Advance 10 minutes**. Debate misses check-in. The same deadline rule runs on a shared desk when someone next opens or refreshes it.
3. Choose **Student B**. Film has the hall, P1 and P2. Theatre keeps its place. The original status link now shows zero free. Post that link in WhatsApp so the next reader sees current availability without seeing anyone’s check-in code.
4. Choose **Reset demo** → **Reset with 3 projectors**. As **Admin/Warden**, advance ten minutes again. This time Theatre gets the hall. Queue order stayed the same. The extra projector made the first request possible.

## From a request to a returned camera

1. As **Student A**, request the Open Air Auditorium for Campus Premiere, 160 people, two hours and one camera. **Pending** means what the Google Form receipt meant. The request arrived and nothing is reserved yet.
2. As **Admin/Warden**, approve the event. Relay checks the hall and camera together. Read the desk code. As **Student A**, check in before the deadline.
3. Back at the desk, verify camera C1 on issue and again on return. That’s how the next organiser knows which camera is back. Returning it closes the loan. The room stays booked until cancellation or expiry.

## Try separate devices

Create a shared desk on a fresh browser. Send one private pass to each student. They can request a court, study room, equipment or venue bundle. Add a third alias and show the warden view updating automatically after a request. Schedule a repair on a vacant court and watch the public availability change. Shared desks use elapsed time and have no simulated clock or role switch.

[Request path and transaction boundary](../CODE_QUALITY.md) · [Database race proof](database.md) · [Access limits](../SECURITY.md)
