+++
title = "Understand How Services Run and Operate in Production"
description = "Over the past few years, I've interviewed dozens of software engineers who didn't know how their own services ran in production."
date = 2023-09-06
draft = false

[taxonomies]
tags = ["software-engineering", "production", "devops", "platform-engineering"]

[extra]
keywords = "software-engineering, production, devops, platform-engineering"
kind = "note"
static_thumbnail = "/images/social-understand-how-services-are-run-and-operate-in-production.png"

+++

Over the past few years, I've interviewed dozens of software engineers who didn't know how
their own services ran in production. The reason for that is a growing tendency in
software engineering to put our faith in the infrastructure team, the magic of the cloud, Docker,
Kubernetes, and whatnot.

<!-- more -->

A conversation with a candidate usually goes like this.

<blockquote class="dialogue" aria-label="A typical interview">
<p class="q"><strong>Interviewer:</strong> How do you ship your service to production?</p>
<p class="a"><strong>Candidate:</strong> We build Docker images and run containers.</p>

<p class="q"><strong>Interviewer:</strong> Sounds cool! Can you tell me about the resource requirements for a container?</p>
<p class="a"><strong>Candidate:</strong> Hmm, to be honest, I don’t know the details. The DevOps folks take care of that.</p>

<p class="q"><strong>Interviewer:</strong> (Discussing a Python app) OK. And what application server do you use?</p>
<p class="a"><strong>Candidate:</strong> Application server? (Some people even reply, “You mean WSGI?”)</p>

<p class="q"><strong>Interviewer:</strong> Yes, the thing that handles web requests and runs your Python code.</p>
<p class="a"><strong>Candidate:</strong> Hmm, let me open the project repo and check…</p>
<p class="a"><strong>Candidate:</strong> It’s… Gunicorn!</p>

<p class="q"><strong>Interviewer:</strong> Great. Can you estimate how many requests the web application can handle?</p>
<p class="a"><strong>Candidate:</strong> I don’t think so, because we don’t do load testing.</p>

<p class="q"><strong>Interviewer:</strong> So, it’s not possible to make even a rough estimate?</p>
<p class="a"><strong>Candidate:</strong> Nope.</p>

<p class="q"><strong>Interviewer:</strong> OK. Do you understand what happens at the process and thread level when the application server handles a request?</p>
</blockquote>

This is where the conversation hits a dead end. Many candidates don't. And that's a red flag for me.
It gets worse when a candidate claims to have experience with (semi)async services in production
but can't explain [the server model](https://docs.gunicorn.org/en/stable/design.html#server-model)
they've chosen or how it affects the way their services run (including how they allocate and consume resources).

You might say, "Why do I need to know all that low-level stuff in the 2020s?"

Fair enough... if you don't develop software for thousands of users, have an unlimited budget for
underutilized hardware, don't design distributed systems, or simply have an SRE team ready to
solve all possible issues for you. Otherwise, please do.
