SELECT
  ws.member_id,
  wl.exercise_id,
  wl.exercise_name,
  ws.session_date,
  max(sl.weight_kg) AS best_weight_kg,
  sum(sl.reps_done) AS total_reps,
  count(sl.id) AS sets_done
FROM
  (
    (
      workout_sessions ws
      JOIN workout_logs wl ON ((wl.session_id = ws.id))
    )
    JOIN set_logs sl ON (
      (
        (sl.workout_log_id = wl.id)
        AND sl.is_completed
      )
    )
  )
WHERE
  (ws.status = 'completed' :: session_status)
GROUP BY
  ws.member_id,
  wl.exercise_id,
  wl.exercise_name,
  ws.session_date;