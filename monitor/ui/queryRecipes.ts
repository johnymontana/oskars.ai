export const QUERY_RECIPES = {
  example: {
    label: "Load example",
    cypher: "MATCH (n:GbuildNode) RETURN n.slug AS node, n.status AS stored_status ORDER BY node LIMIT 20",
  },
  readiness: {
    label: "Readiness",
    cypher: `MATCH (n:GbuildNode)
WHERE n.status = 'pending'
OPTIONAL MATCH (n)-[:DEPENDS_ON]->(upstream:GbuildNode)
WITH n, [d IN collect(upstream) WHERE NOT d.status IN ['completed', 'cancelled'] | d.slug] AS waiting_on
RETURN n.slug AS task, CASE WHEN size(waiting_on) = 0 THEN 'ready' ELSE 'waiting' END AS readiness, waiting_on
ORDER BY task LIMIT 20`,
  },
  latestFailure: {
    label: "Latest failure",
    cypher: `MATCH (n:GbuildNode)-[:REVIEWED]->(r:Review)
WHERE n.status = 'failed' AND r.verdict = 'fail'
WITH n, r ORDER BY r.attempt DESC
WITH n, head(collect(r)) AS latest
RETURN n.slug AS task, latest.attempt AS attempt, latest.failed_criteria AS failed_criteria,
       latest.checklist AS checklist, latest.at AS reviewed_at
ORDER BY task LIMIT 20`,
  },
  lineage: {
    label: "Field lineage",
    cypher: `MATCH (n:GbuildNode)-[:INPUT]->(i:Field)-[:FROM]->(o:Field)<-[:OUTPUT]-(producer:GbuildNode)
RETURN n.slug AS task, i.name AS input, producer.slug AS producer, o.name AS output, o.value AS value
ORDER BY task, input LIMIT 20`,
  },
}
