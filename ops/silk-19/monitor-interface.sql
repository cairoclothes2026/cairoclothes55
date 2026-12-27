-- Anonymous operations only. Cache hits for grid revalidation save the reported bytes.
SELECT blob1 AS operation, blob2 AS state, double2 AS response_status,
       SUM(_sample_interval) AS events,
       quantileExactWeighted(0.95)(double1, _sample_interval) AS p95_ms,
       SUM(double3 * _sample_interval) AS bytes_processed_or_saved
FROM cc_performance_v1
WHERE timestamp >= NOW() - INTERVAL '24' HOUR
  AND blob1 IN ('page','catalog','grid','product-write','photos','producer','photo-retry','photo-alerts','queue','notification')
GROUP BY operation, state, response_status
ORDER BY operation, state, response_status;

-- Compare interaction and content timing per device without collecting URLs.
SELECT blob1 AS metric, blob2 AS screen, SUM(_sample_interval) AS samples,
       quantileExactWeighted(0.75)(double1, _sample_interval) AS p75_ms
FROM cc_performance_v1
WHERE timestamp >= NOW() - INTERVAL '24' HOUR AND blob1 IN ('LCP','INP')
GROUP BY metric, screen
ORDER BY metric, screen;

-- Cumulative layout shift has no time unit.
SELECT blob2 AS screen, SUM(_sample_interval) AS samples,
       quantileExactWeighted(0.75)(double1, _sample_interval) AS p75_cls
FROM cc_performance_v1
WHERE timestamp >= NOW() - INTERVAL '24' HOUR AND blob1 = 'CLS'
GROUP BY screen
ORDER BY screen;
