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

The story of how I spent more hours fighting with Content Security Policy configs than migrating
a Rails application to DigitalOcean.

_TL;DR: Check your `/etc/letsencrypt/options-ssl-nginx.conf` file_
_and make sure you don't have CSP or other security headers conflicting with Rails headers in there._

<!-- more -->

---

Some time ago, I was working on a Rails project running on AWS. The architecture of that
application was pretty simple:

* The monolith encapsulates all the required business logic and is served by Puma.
* The deployment process is organized around AWS Elastic Beanstalk and its
[config files](https://docs.aws.amazon.com/elasticbeanstalk/latest/dg/ebextensions.html).
* An Amazon Elastic Load Balancer (ELB) sits in front of the application instances.
* Any application instance[^1] includes Nginx that acts as a _reverse proxy_ for Puma.
* Amazon RDS for PostgreSQL serves as the primary database.
* A tiny Redis cluster on Amazon ElastiCache and Sidekiq are used for processing background jobs.

Choosing the AWS platform, the team was hoping to scale infrastructure with minimum effort.
And it went well, especially for such a small startup. What didn't work out was the business model,
and the company eventually failed. Management took a decision to keep the product's website running
and migrate the infrastructure to the cheapest cloud – DigitalOcean.

The migration process wasn't hard:

* Create a droplet and do the initial setup (permissions, firewall, packages, etc.)
* Create a database and restore the dump.
* Set up Redis for Sidekiq jobs.
* Move all static files to the droplet.
* Choose a deployment tool (Capistrano in my case) and deploy the application.
Make sure Puma processes are running.
* Set up Nginx and configure it as a reverse proxy for Puma.
* Install Certbot and
[obtain an SSL certificate](https://www.digitalocean.com/community/tutorials/how-to-secure-nginx-with-let-s-encrypt-on-ubuntu-16-04).
* Restart Nginx.
* Update DNS records.

And that's it! It took me only a few hours to spin up a new environment. I checked the website.
At first glance, it was working well – I could sign up, sign in, and do some stuff with the product.
I thought, "My work is done here." But all of a sudden, I noticed missing fonts and some other
static assets. That looked strange to me. I opened Chrome DevTools and found tens of
similar errors:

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
and `X-XSS-Protection` were duplicated all over the place with the strictest rules, which I hadn't set up.
And that's why I got all these CSP errors. What the heck?!

I knew that Rails 5.2 had introduced
[a built-in DSL for configuring Content Security Policy](https://github.com/rails/rails/pull/31162)
with default presets. But we had been using Rails 5.2 for a long time and hadn't had such an issue while
running on AWS. Just as an experiment, I removed our `config/initializers/content_security_policy.rb`
initializer and deployed the app one more time. Almost nothing changed. I spent an hour trying
to figure out what was wrong with the Rails application but didn't find any good reason.

After taking a short break, I decided to look at the problem from a different angle.
What would a DevOps / SysAdmin guy do first in such a situation? Probably check the configs of
third-party packages. Obviously, the right candidate for that is Nginx. I got the idea that Nginx
somehow adds problematic headers to all HTTP requests. Seems to be a good start 💡

Reading `/etc/nginx/nginx.conf` and other general configs didn't help much.
Everything looked good to me. I was stuck. My last hope was the
`/etc/nginx/sites-enabled/mysite.conf` config file for the running website:

```nginx
# ...

ssl_certificate /etc/letsencrypt/live/mysite-0001/fullchain.pem;
ssl_trusted_certificate /etc/letsencrypt/live/mysite/chain.pem;
ssl_certificate_key /etc/letsencrypt/live/mysite-0001/privkey.pem;
include /etc/letsencrypt/options-ssl-nginx.conf;
ssl_dhparam /etc/letsencrypt/ssl-dhparams.pem;

# ...
```

Finally, I found one line staring at me:

```nginx
include /etc/letsencrypt/options-ssl-nginx.conf;
```

I opened the file and, voilà!

```nginx
# ...

add_header Strict-Transport-Security "max-age=15768000; includeSubdomains; preload;";
add_header Content-Security-Policy "default-src 'none'; frame-ancestors 'none'; script-src 'self'; img-src 'self'; style-src 'self'; base-uri 'self'; form-action 'self';";
add_header Referrer-Policy "no-referrer, strict-origin-when-cross-origin";
add_header X-Frame-Options SAMEORIGIN;
add_header X-Content-Type-Options nosniff;
add_header X-XSS-Protection "1; mode=block";
```

I commented out the security headers and rolled back the Rails initializer. After restarting Nginx, my issue was gone.

P.S. It's very nice that software, frameworks, and libraries attempt to protect developers from
security breaches. But sometimes that could lead to unpredictable and undocumented behavior.
And I recently had this experience. The experience of different pieces of software silently fighting with
each other for our safety.

[^1]: Orchestrated by Elastic Beanstalk
