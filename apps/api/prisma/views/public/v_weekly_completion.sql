SELECT
  a.member_id,
  a.id AS assignment_id,
  wp.days_per_week AS planned_days,
  (
    count(ws.id) FILTER (
      WHERE
        (
          (ws.status = 'completed' :: session_status)
          AND (
            ws.session_date >= (
              date_trunc(
                'week' :: text,
                (gym_today()) :: timestamp WITH time zone
              )
            ) :: date
          )
        )
    )
  ) :: integer AS completed_this_week
FROM
  (
    (
      member_workout_plans a
      JOIN workout_plans wp ON ((wp.id = a.plan_id))
    )
    LEFT JOIN workout_sessions ws ON ((ws.assignment_id = a.id))
  )
WHERE
  (a.status = 'active' :: assignment_status)
GROUP BY
  a.member_id,
  a.id,
  wp.days_per_week;