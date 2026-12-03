# The current grade is the points accumulated so far

A category's grade is the plain average of its activities, so each activity carries an equal share of its category's weight: the category's weight divided by the number of activities in it. The Current Grade adds up, for every activity the student has a published, graded result in, that share times the grade. It is the points accumulated toward 5.0, the way students already read "acumulado". The rest of the weight is still open: unpublished activities, Pending ones and categories with no activities yet. "Needed to pass" is the average the student needs on that open weight for the final grade to round to 3.00, that is, to reach 2.995 before rounding.

We considered averaging only what has been graded, so a 4.0 student shows 4.0 from the first week. It reads well early in the term, but it leaves no open weight to compute "needed to pass" from, and a category with one of fourteen workshops graded would count at its full weight.

## Consequences

- The current grade starts at 0 and grows through the term. Screens show it next to the weight already evaluated ("1,85 de 5,00 · 45 % evaluado").
- Adding an activity to a category splits that category's weight among more activities, so the current grade can go down when the teacher adds an activity.
- A grading period's grade is the points accumulated in it divided by its weight.
- The Final Grade uses every activity. A Pending activity adds no points, so the final grade is marked incomplete, and exports warn ([ADR 0003](0003-pending-versus-zero.md)).
- "Needed to pass" is rounded up to 2 decimals, so reaching it always passes. Bonus points are not counted in it.
