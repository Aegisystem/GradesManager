# Round grades only at the end

Grades are computed at full precision through every level (criterion → activity → category → grading period → final grade). They are rounded to 2 decimals, half-up, only when a grading-period grade or the final grade is produced, because that is what the university receives. 3.00 passes. We considered rounding each activity to 2 decimals, as the old Excel did for one exam, so students could recompute their final grade by hand from what they see. The teacher chose end-only rounding so rounding error never accumulates.

## Consequences

- Activity grades shown with 2 decimals may not add up exactly to the final grade shown. This is expected, not a bug.
- The final grade is computed from unrounded category grades, not from the rounded grading-period grades. If the university's system derives the final grade from the grading-period grades it receives, the two may differ by 0.01. Check this once against the official system.
- The grade engine must use exact decimal arithmetic, not binary floats. With floats, 2.995 can round to 2.99 and fail a student.
