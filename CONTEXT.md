# GradesManager

An online gradebook: teachers grade and publish, and students check their own grades by signing in with Google. The code and this glossary are in English; the UI is in Spanish, so each term lists the word the UI shows.

## People

**Admin**:
The person who invites and deactivates teachers and sets term dates. Has access to every section.
_UI_: Administrador
_Avoid_: Superuser, coordinator

**Teacher**:
The person in charge of a section: defines its evaluation plan, grades, publishes and loads the roster.
_UI_: Docente
_Avoid_: Professor, instructor

**Teaching Assistant**:
A person a teacher authorizes to grade specific activities and take attendance in a section. Cannot publish, change weights or see final grades.
_UI_: Monitor
_Avoid_: Monitor (in code), TA, helper

**Student**:
A person on a section's roster, identified by student code and institutional email. Sees only their own published grades.
_UI_: Estudiante
_Avoid_: Pupil, user, learner

**Role**:
What a person is within one section: teacher, teaching assistant or student. The same person can hold different roles in different sections.
_UI_: Rol
_Avoid_: Profile, permission

## Sections

**Subject**:
The curriculum course a section teaches (e.g. 22A57). Only identifies the section: every section has its own evaluation plan.
_UI_: Materia
_Avoid_: Course, class

**Term**:
The academic semester a section runs in (e.g. 2026B), with start and end dates.
_UI_: Periodo
_Avoid_: Semester, period, cycle

**Section**:
A subject that a teacher teaches in a term to a roster (e.g. 22A57 Gr 01 – 2026B).
_UI_: Grupo
_Avoid_: Group, course, class

**Roster**:
The students of a section, loaded by the teacher with code, name and institutional email.
_UI_: Lista de clase
_Avoid_: Enrollment list, class list

**Withdrawn**:
A student who left the roster. Keeps their grades but no longer appears in the gradebook.
_UI_: Retirado
_Avoid_: Deleted, dropped, inactive

**Team**:
Students of a section who work together on the project. The teacher builds teams. A team grade is copied to each member at grading time.
_UI_: Equipo
_Avoid_: Group (reserved for the UI word for Section)

**Closed**:
A section the teacher closed after reporting final grades. Read-only; students still see it. Reopening it requires a reason and is recorded in the history.
_UI_: Cerrado
_Avoid_: Archived, finished

## Evaluation

**Grade**:
A 0–5 value for a student on a criterion, activity, category, grading period or section.
_UI_: Nota
_Avoid_: Note, mark, score

**Gradebook**:
The table of all grades in a section: students in rows, activities in columns.
_UI_: Sábana
_Avoid_: Spreadsheet, grade sheet

**Evaluation Plan**:
A section's categories and their weights, which add up to 100%.
_UI_: Plan de evaluación
_Avoid_: Syllabus, grading scheme

**Category**:
An item of the evaluation plan with a weight in the final grade. It is either a standalone activity with its own weight (e.g. Parcial 1 10%, kind "single") or a group whose grade is the average of its activities (e.g. Talleres 20% = average of 14 workshops, kind "group").
_UI_: Actividad (standalone) · Grupo de actividades (group)
_Avoid_: Component (clashes with UI components), item

**Grading Period**:
A reporting slice of the term that the university receives a grade for. Each category belongs to one; its weight is the sum of its categories' weights. Sections have 3 by default.
_UI_: Corte
_Avoid_: Cut, checkpoint, term

**Activity**:
A concrete piece of work that gets graded (a workshop, an exam, a project milestone). Has a brief link and a rubric.
_UI_: Actividad
_Avoid_: Assignment, task, evaluation

**Brief**:
The external document that describes an activity. Only its link is stored.
_UI_: Enunciado
_Avoid_: Instructions, statement, handout

**Rubric**:
An activity's criteria and their weights, which add up to 100%.
_UI_: Rúbrica
_Avoid_: Grading matrix

**Criterion**:
One graded aspect of an activity (e.g. Diagramas 50%). Its grade is 0–5, or points out of a total converted to the 0–5 scale.
_UI_: Criterio
_Avoid_: Item, aspect

**Late Submission**:
A mark the teacher puts on a student in an activity that requires on-time delivery. Sets that activity's grade to 0.
_UI_: Entrega tarde
_Avoid_: Overdue, late penalty

**Override**:
One team member's grade that replaces the team grade on an activity (e.g. someone who did not present).
_UI_: Ajuste individual
_Avoid_: Exception, manual grade

**Feedback**:
A written comment to a student about an activity.
_UI_: Observación
_Avoid_: Comment, note, remark

**Publish**:
Make an activity's grades visible to students. Before publishing, only the teacher and teaching assistants see them. Cannot be undone.
_UI_: Publicar
_Avoid_: Release, show

**Pending**:
The state of a student's grade on an activity when no criterion is graded. Does not count toward the current grade. If at least one criterion is graded, empty criteria count as 0.
_UI_: Pendiente
_Avoid_: Blank, empty, ungraded

**Not Submitted**:
A mark that makes a student's grade on an activity 0, whatever its criteria say. The criteria keep their values, so removing the mark restores the grade.
_UI_: No entregó
_Avoid_: Missing, zero, absent

**Exempt**:
A mark the teacher puts on one student in one activity of a group: that activity leaves the student's group average, which is taken over the group's other activities (ADR 0005). Only for activities in a group, and at least one activity of the group must still count. The criteria keep their values, so removing the mark restores the grade. Unlike Pending, it is a decision: it is not counted as Pending when publishing, and after publishing, changing it is an Amendment.
_UI_: No cuenta (the student sees «No cuenta para tu promedio»)
_Avoid_: Excused (that is for absences), skipped, waived

**Amendment**:
A change to a published grade. Requires a reason; the student sees who changed it, when, the old value, the new value and the reason.
_UI_: Modificación
_Avoid_: Correction, edit, revision

**Plan Change**:
A change of weights in the evaluation plan or a rubric after publishing. Requires a reason; students see it.
_UI_: Cambio de plan
_Avoid_: Reweighting, weight adjustment

**History**:
The record of every amendment, plan change and reopening in a section, including the admin's. Nothing is ever deleted from it.
_UI_: Historial
_Avoid_: Audit log, log

**Bonus Points**:
Tenths the teacher adds directly to a student's final grade, each with a reason. They cannot push the final grade above 5.0.
_UI_: Puntos ganados
_Avoid_: Extra credit, bonus

**Final Grade**:
A student's grade in a section: the weighted sum of categories plus bonus points. Rounded to 2 decimals only at the end; 3.00 or more passes.
_UI_: Definitiva
_Avoid_: Total, overall grade

**Current Grade**:
The points a student has accumulated toward the final grade from activities published so far. Each activity carries an equal share of its category's weight; unpublished and Pending activities are still open (ADR 0004).
_UI_: Acumulado
_Avoid_: Partial grade, projection, running grade

**Needed to Pass**:
The average a student needs on the weight still open for their final grade to reach 3.00. It can be "already reached" or "no longer reachable" when it would exceed 5.0.
_UI_: Para pasar
_Avoid_: Target, goal, minimum

## Attendance

**Schedule**:
The weekdays a section meets (1 to 3 per week).
_UI_: Horario
_Avoid_: Calendar, timetable

**Session**:
One planned class of a section on a date. Generated from the schedule within the term, skipping Colombian holidays. The teacher can cancel one or add an extra one.
_UI_: Sesión
_Avoid_: Class, meeting, lecture

**Absence**:
A session the student did not attend.
_UI_: Inasistencia
_Avoid_: Falla, miss

**Excused Absence**:
An absence with an excuse the teacher accepted. Does not count toward attendance failure.
_UI_: Inasistencia justificada
_Avoid_: Excuse, justified miss

**Attendance Failure**:
A student fails the section when their unexcused absences exceed 20% of planned sessions, whatever their final grade. The final grade is still computed and reported, with the attendance failure flagged beside it.
_UI_: Pérdida por inasistencia
_Avoid_: Failed by absences

## External systems

**MATR43**:
The university's "Lista de clases – directorio alumnos" report, the source of rosters. One file can contain several sections; its layout is stable.
_Avoid_: Class list export, listing

**Nous**:
The teacher's own assessment platform. Later it will be the source of bulk-imported results.
_Avoid_: Quiz platform, LMS
