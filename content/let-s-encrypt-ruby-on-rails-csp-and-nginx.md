+++
title = "Let's Encrypt, Ruby on Rails 5.2, Content Security Policy and Nginx"
description = "Troubleshooting conflicting Content Security Policy headers from Certbot's Nginx SSL configuration and Ruby on Rails 5.2 after a migration to DigitalOcean."
date = 2019-03-01
draft = false

[taxonomies]
tags = ["lets-encrypt", "certbot", "ruby-on-rails", "csp", "nginx"]

[extra]
keywords = "let's encrypt, certbot, ruby on rails 5.2, content security policy, csp, nginx, security headers"
kind = "article"

static_thumbnail = "/images/social-let-s-encrypt-ruby-on-rails-csp-and-nginx.png"

+++

The story of how I spent more time fighting with Content Security Policy configs than I did
migrating a Rails application to DigitalOcean.

_TL;DR: Check your `/etc/letsencrypt/options-ssl-nginx.conf` file_
_and make sure none of the security headers in there, CSP included, conflict with those set by Rails._

<!-- more -->

---

Some time ago, I was working on a Rails project running on AWS. The architecture was pretty simple.

* All the business logic lived in a monolith served by Puma.
* We used AWS Elastic Beanstalk and its
[config files](https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/ebextensions.html) for deployments.
* An Amazon Elastic Load Balancer (ELB) sat in front of the application instances.
* Each instance[^1] ran Nginx as a _reverse proxy_ for Puma.
* Amazon RDS for PostgreSQL was our primary database.
* We used Sidekiq and a tiny Redis cluster on Amazon ElastiCache to process background jobs.

The team chose AWS hoping to scale the infrastructure with minimal effort.
And that worked out pretty well, especially for such a small startup. What didn't work out was
the business model, and the company eventually failed. Management decided to keep the product's
website running and move the infrastructure to the cheapest cloud provider – DigitalOcean.

The migration wasn't hard.

* Create a droplet and do the initial setup (permissions, firewall, packages, etc.).
* Create a database and restore it from the dump.
* Set up Redis for Sidekiq jobs.
* Move all the static files to the droplet.
* Choose a deployment tool (Capistrano in my case) and deploy the application.
Make sure the Puma processes are running.
* Set up Nginx as a reverse proxy for Puma.
* Install Certbot and
[obtain an SSL certificate](https://www.digitalocean.com/community/tutorials/how-to-secure-nginx-with-let-s-encrypt-on-ubuntu-16-04).
* Restart Nginx.
* Update the DNS records.

And that's it! It took me only a few hours to spin up a new environment. I checked the website.
At first glance, everything worked – I could sign up, sign in, and do some stuff with the product.
I thought, "My work here is done." But then I noticed that some fonts and other static assets
were missing. That looked strange to me. I opened Chrome DevTools and found dozens of
similar errors.

<figure class="article-figure">
  <img
    src="/images/csp.png"
    alt="Content Security Policy (CSP) errors"
    width="1004"
    height="218"
    loading="lazy"
    decoding="async"
  />
  <figcaption class="media-caption">Content Security Policy (CSP) errors</figcaption>
</figure>

🤔 Hmmm... Then I checked the response headers. `Strict-Transport-Security`,
`Content-Security-Policy`, `Referrer-Policy`, `X-Frame-Options`, `X-Content-Type-Options`,
and `X-XSS-Protection` were duplicated all over the place. The extra headers had some pretty
strict rules that I hadn't configured. And that explained all those CSP errors. What the heck?!

I knew that Rails 5.2 had introduced
[a built-in DSL for configuring Content Security Policy](https://github.com/rails/rails/pull/31162)
with some default settings. But we'd been using Rails 5.2 for a long time and had never run into
this problem on AWS. Just as an experiment, I removed our `config/initializers/content_security_policy.rb`
initializer and deployed the app again. Almost nothing changed. I spent an hour trying
to figure out what was wrong with the Rails app. I couldn't find a thing.

After a short break, I decided to look at the problem from a different angle.
What would a DevOps guy or a sysadmin do first in my shoes? Probably check the configs
of third-party packages. Nginx was the obvious place to start. What if Nginx was adding
those headers to every HTTP response? Sounded promising 💡

Reading through `/etc/nginx/nginx.conf` and the other global configs didn't help much.
Everything looked good to me. I was stuck. My last hope was the config file for the site
itself, `/etc/nginx/sites-enabled/mysite.conf`.

```nginx
# ...

ssl_certificate /etc/letsencrypt/live/mysite-0001/fullchain.pem;
ssl_trusted_certificate /etc/letsencrypt/live/mysite/chain.pem;
ssl_certificate_key /etc/letsencrypt/live/mysite-0001/privkey.pem;
include /etc/letsencrypt/options-ssl-nginx.conf;
ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;

# ...
```

And there it was, staring me in the face.

```nginx
include /etc/letsencrypt/options-ssl-nginx.conf;
```

I opened the file and voilà!

```nginx
# ...

add_header Strict-Transport-Security "max-age=15768000; includeSubdomains; preload;";
add_header Content-Security-Policy "default-src 'none'; frame-ancestors 'none'; script-src 'self'; img-src 'self'; style-src 'self'; base-uri 'self'; form-action 'self';";
add_header Referrer-Policy "no-referrer, strict-origin-when-cross-origin";
add_header X-Frame-Options SAMEORIGIN;
add_header X-Content-Type-Options nosniff;
add_header X-XSS-Protection "1; mode=block";
```

I commented out the security headers and undid my change to the Rails initializer.
I restarted Nginx, and the problem was gone.

P.S. It's nice that frameworks and libraries try to protect us developers from security breaches.
But sometimes that can lead to unpredictable and undocumented behavior. And I'd just seen it
firsthand. Different pieces of software silently fighting each other for our safety.

[^1]: Orchestrated by Elastic Beanstalk
