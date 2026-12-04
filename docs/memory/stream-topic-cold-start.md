# Stream consumer on a cold start

- `stream` joins the Kafka group `stream.transcode.request-<stand>-stream` as soon as its reader
  is created. If the topic does not exist yet, the member is assigned 0 partitions (kafka-go logs
  `subscribed to topics and partitions: map[]`) and never rejoins after the topic appears:
  `kafka-consumer-groups.sh --describe --members` keeps showing `#PARTITIONS 0`.
- The topic is created by `media-service` (`pods/media/src/index.ts:62`), not by the stand
  bootstrap: `pods/server` `queue.createTopics` does not list the transcode topics. On a
  recreated stand both pods start together, and stream usually wins the race.
- Symptom: drive/video sanity tests time out after 60 s, `datalake` derived blobs never appear,
  media logs `transcode request` every upload, stream logs nothing. Restarting stream alone
  fixes it until the next fresh stand.
- Fix in `foundations/stream/internal/pkg/queue/queue.go` (`WaitForTopic`): poll the broker until
  the topic has partitions, and create the consumer only after that. `main.go` logs and waits;
  it does not fail or create the topic. The wait uses `Conn.ReadPartitions()` **without a topic
  name**: `ReadPartitions(topic)` sends Metadata v6 with `AllowAutoTopicCreation=true`, and a
  broker with `auto.create.topics.enable=true` creates the topic from that probe - the "wait"
  then creates what it was waiting for.
- Verified by deleting the topic with both deployments at 0 replicas: stream alone kept the
  topic absent for 15 s (`waiting for transcode request topic`), then media created it, stream
  logged `topic is ready`, the group member got 1 partition and `drive/video.spec.ts` passed 2/2.
