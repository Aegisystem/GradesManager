# An Exempt activity leaves the student's group average

Sometimes a teacher leaves one student's grade in a group of activities empty on purpose (an illness, a workshop given before they joined the course). A Pending grade cannot say that: it counts as 0 in the group, period and final grades ([ADR 0003](0003-pending-versus-zero.md)), and it keeps the weight open forever. So the teacher marks that student Exempt on that activity («No cuenta»). For that student, the activity is no longer part of the group: the group's weight is shared among the other activities, and its grade is their average.

We considered copying the student's average of the other activities into the exempt one. It gives the same group grade, but it invents a grade the student never got, shows up as a number in the Sábana and exports, and changes silently whenever another activity is graded. We also considered letting the teacher set the activity's weight to 0 for one student, which is the same idea with more to explain.

## Consequences

- Only activities in a group can be Exempt. A standalone activity is its own plan item: leaving it out would leave its weight with nowhere to go.
- At least one activity of the group must still count for the student; the save refuses to mark the last one.
- The mark leaves the criteria untouched, like Not Submitted, so removing it brings the grade back.
- Exempt is not Pending: publishing does not count it, and the student sees «No cuenta para tu promedio». After publishing, marking a Pending student is their first decision and goes to History like a first grade; any later change is an Amendment with a reason.
- Removing activities from a group after marking can still leave a student with every remaining activity Exempt. Their group then has no activities, like an empty category: its weight stays open.
