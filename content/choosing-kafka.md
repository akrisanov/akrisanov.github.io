+++
title = "Choosing Apache Kafka for a New Project: A Questionnaire"
description = "You're starting a new project with Apache Kafka. Before setting up the brokers and writing producers and consumers, what questions should you ask yourself?"
date = 2023-08-29
draft = false

[taxonomies]
tags = ["kafka", "event-driven-architecture", "system-design"]

[extra]
keywords = "kafka, event-driven-architecture, system-design"
kind = "note"
split_title = true
static_thumbnail = "/images/social-choosing-kafka.png"

+++

In modern projects where there's a need to process events — a set of messages or a stream of
data — developers often propose Apache Kafka as the infrastructure solution. This isn't always a
well-considered choice. Even when a classic broker like ActiveMQ would do, marketing sometimes prevails.

But let's assume that you've deliberately chosen Kafka, or that the infrastructure team has
left you no alternative. Before setting up the broker parameters and writing producers and consumers,
what questions should you ask yourself? To ensure a smooth start, I've prepared the following
checklist.

1. The amount of data the producers are going to generate →
   Will **the network** have enough bandwidth for the entire system and its critical components?
   Can you make use of [message compression](https://www.conduktor.io/kafka/kafka-message-compression/)?

2. **[Data retention policy](https://strimzi.io/blog/2021/12/17/kafka-segment-retention/)** →
   How long do you need to keep the data? Consider the business and data protection requirements of
   the product you're developing, as well as the cost of storing the data.

3. **Message sending guarantees ([acks](https://www.conduktor.io/kafka/kafka-producer-acks-deep-dive/))** →
   Find the right balance between latency and durability when replicating messages.

4. **Message delivery guarantees** → How critical is message loss or duplication to your business?
   Are [idempotency](https://www.conduktor.io/kafka/idempotent-kafka-producer/)
   and [transactions](https://www.confluent.io/blog/transactions-apache-kafka/) needed?

5. **What [partitioning strategy](https://redpanda.com/guides/kafka-tutorial/kafka-partition-strategy) will producers use?** →
   Is the default partitioner appropriate?

6. For a particular topic, is it important to store the entire message log, or is the latest value
   for each key enough? → Consider using
   **[compacted topics](https://docs.confluent.io/kafka/design/log_compaction.html)**.

7. **Do the topics you've created require a [consumer group](https://www.conduktor.io/kafka/kafka-consumer-groups-and-consumer-offsets/)?** →
   How do you plan to scale your consumers and increase their throughput? What happens when the
   group is [rebalanced](https://www.verica.io/blog/understanding-kafkas-consumer-group-rebalancing/)?

That's it. The checklist is by no means exhaustive and only covers the essentials.
It leaves out a lot of things, such as data encryption, authentication, authorization, and cluster
configuration — assuming that the SRE team or some PaaS provider will take care of all that for you.
