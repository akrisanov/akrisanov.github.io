+++
title = "My \"It's Not DNS\" Story"
description = "An incident story about DNS resolution failures on Linux VMs and the troubleshooting process that led to the real root cause."
date = 2023-08-12
draft = false

[taxonomies]
tags = ["dns", "linux", "incident-response", "troubleshooting"]

[extra]
keywords = "dns, linux, incident-response, troubleshooting"
kind = "article"
static_thumbnail = "/images/social-it-is-not-dns.png"

+++

Summer of 2019. I've just joined a large retail company as a tech lead. The company is going
through a digital transformation. The project I'm taking over doesn't even have a full team yet,
which means I'll be wearing all sorts of hats until I hire someone to share the workload.
You could say I'm the only "developer" on the team. And the services are already in production.
They're part of a lead generation funnel for one of the grocery chains. So if something
goes down, the company loses potential customers and revenue. To complicate matters, the external
team that built the services has already left without handing over proper documentation.

Over the next few days, I try to figure out how the services run in production, write the missing
README and system design docs, and draw up an initial list of maintenance tasks. All goes well,
and I manage to deploy some changes to the backend. It's Friday afternoon, so I still have time
to roll them back if I've made a mistake. But I don't see anything suspicious all day,
and I leave the office for the weekend.

The fun begins on Sunday. Since I'm in charge of the project, I'm the one on call.
Our support team calls me. Every now and then, the web app stops responding,
and customers are complaining.

The first thing I do is open my browser to see what our users are seeing. Surprisingly, the page
loads just fine. I hit refresh – same result. Then I turn off Wi-Fi on my iPhone and open
Safari – a 504. It's an Nginx error page. Now we're getting somewhere.

<figure class="article-figure">
  <img
    src="/images/karusel-arch.webp"
    alt="Simplified diagram of the project architecture"
    width="1464"
    height="1382"
    loading="lazy"
    decoding="async"
  />
  <figcaption class="media-caption">Simplified diagram of the project architecture</figcaption>
</figure>

I open the monitoring dashboard. CPU usage is low. More than half the memory is free.
Plenty of disk space on each VM. No spikes in network traffic.
The Nginx logs just confirm that the backend isn't responding in time.
I should check the backend logs. Nothing there. No errors at all.

At this point, I start to blame the network and call the network infrastructure team.
These guys work across the whole company and might be able to see something I can't.
We spend an hour investigating together and come up empty. It's already Sunday evening,
and I'm starting to lose hope.

I decide to take a break and go for a walk. When I get back, I try to SSH into a VM again.
This time I notice it takes a few seconds for the prompt to appear. "It can't be DNS,"
I say to myself. To prove it, I ping a public domain from our network. Again, a few seconds
go by before the first reply. After that, the packets are flying without a hitch.
"If DNS were down, the infrastructure team would notice," I tell myself.
Before I escalate this to senior management, I decide to check the DNS configuration
on the backend VMs.

The `/etc/resolv.conf` file contains DNS resolver configuration in the following format:

```text
nameserver [ip]
nameserver [ip]
```

In my developer's mind, a Linux machine gets these records at boot time and caches them.
It then consults this file to resolve domain names. What could possibly go wrong? Well, I ask
the infrastructure team about the IP addresses I see in `/etc/resolv.conf` and get a surprising
answer. "The IP addresses are DNS load balancers, and the first one in the list is currently down."
Now I see why it takes so long to get an SSH prompt or that first ping reply.
The first DNS load balancer is down, so the resolver has to wait for the query to time out
before trying the second IP address.

I remove the first nameserver from `/etc/resolv.conf` and flush the DNS cache on each VM.
A few seconds later, the 504s disappear. In the morning, we'll discuss the incident with
the infrastructure team and senior management. Fun week ahead.

<figure class="article-quote">
  <blockquote>
    <p>
      It’s not DNS<br />
      There’s no way it’s DNS<br />
      It was DNS
    </p>
  </blockquote>
  <figcaption class="author">Old Japanese haiku</figcaption>
</figure>
