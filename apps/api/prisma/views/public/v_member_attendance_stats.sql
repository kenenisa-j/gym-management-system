SELECT
  m.id AS member_id,
  (count(a.id)) :: integer AS total_visits,
  (
    count(a.id) FILTER (
      WHERE
        (
          a.local_date >= (
            date_trunc(
              'week' :: text,
              (gym_today()) :: timestamp WITH time zone
            )
          ) :: date
        )
    )
  ) :: integer AS visits_this_week,
  (
    count(a.id) FILTER (
      WHERE
        (
          a.local_date >= (
            date_trunc(
              'month' :: text,
              (gym_today()) :: timestamp WITH time zone
            )
          ) :: date
        )
    )
  ) :: integer AS visits_this_month,
  max(a.local_date) AS last_visit,
  CASE
    WHEN (count(a.id) = 0) THEN (0) :: numeric
    ELSE round(
      (
        (count(a.id)) :: numeric / GREATEST(
          (1) :: numeric,
          (
            ((gym_today() - min(a.local_date))) :: numeric / 7.0
          )
        )
      ),
      1
    )
  END AS avg_visits_per_week
FROM
  (
    members m
    LEFT JOIN attendance a ON ((a.member_id = m.id))
  )
GROUP BY
  m.id;