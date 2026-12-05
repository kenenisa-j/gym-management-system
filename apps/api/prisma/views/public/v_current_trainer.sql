SELECT
  member_id,
  trainer_id,
  start_date AS since
FROM
  member_trainer_assignments mta
WHERE
  (
    (start_date <= gym_today())
    AND (
      (end_date IS NULL)
      OR (end_date >= gym_today())
    )
  );