+++
title = "Seven Steps to Maintain Your Gemfile"
description = "Seven practical steps for maintaining Ruby dependencies, auditing vulnerabilities and licenses, upgrading gems safely, and keeping Gemfiles readable."
date = 2017-08-21
draft = false
aliases = ["posts/seven-steps-to-maintain-your-gemfile"]

[taxonomies]
tags = ["ruby", "gemfile", "best-practices"]

[extra]
keywords = "ruby, bundler, gemfile, dependency management, bundler audit, license finder"
kind = "guide"

static_thumbnail = "/images/social-seven-steps-to-maintain-your-gemfile.png"

+++

If you work with Ruby, you probably use Bundler every day. Bundler manages all the gems
your application or library depends on. You just list them in the Gemfile and run the right
command to install or update them. Sounds easy, right? But you know it's not quite that
simple on big projects or on teams that release often.

In most cases, the Gemfile grows fast. Dependency definitions end up scattered all over the file,
version requirements aren't set properly, and so on and so forth. Have you ever run `bundle update`
and gotten a message about conflicting gems? Or found your hands tied by the very same conflicts
just when a security patch came out for one of your gems? I run into this almost every time
I start working on an application that's already in active development or, even worse,
has been sitting untouched for a while.

In this guide, I'd like to share a few things I do to avoid these problems on projects that
use a Gemfile. Mostly Rails projects.

<!-- more -->

## Step 1: Use RVM or rbenv to keep everyone on the same Ruby version {#step-1-use-rvm-or-rbenv-to-have-a-uniform-ruby-version-across-the-team}

If you use `RVM`, put the Ruby version in `.ruby-version` and the gemset name in `.ruby-gemset`.
Commit both files to version control. Use the same Ruby version on your continuous integration
server and in every environment. This helps keep outdated or incompatible dependencies
from sneaking into your Gemfile.

## Step 2: Keep an eye on Ruby vulnerabilities {#step-2-be-aware-of-language-vulnerabilities}

Make a habit of checking [the Ruby security page](https://www.ruby-lang.org/en/security/).
Subscribe to the mailing list and update Ruby as soon as a security fix is available.

## Step 3: Check your dependencies for vulnerabilities {#step-3-check-for-vulnerable-versions-in-dependencies}

[Bundler Audit](https://github.com/rubysec/bundler-audit) does this for you.
Just run `bundle-audit` and look for the message **No vulnerabilities found**.

If you get any warnings, address them all. Usually, that means doing one of two things.

* Upgrade the vulnerable gem to a patch release that fixes the problem. You can read more
about what Ruby calls a "teeny" version [here](https://www.ruby-lang.org/en/news/2013/12/21/ruby-version-policy-changes-with-2-1-0/).
* Replace `http://` or `git://` in the repository URL with `https://`.

You can also run `bundle-audit` on your continuous integration server and have it fail
the build or test run if it finds any vulnerabilities.

## Step 4: Run a license audit {#step-4-do-a-licensing-audit}

Living in the age of open-source software gives us the luxury of using tons of existing
libraries so we can focus on solving business problems. But most developers don't think
about licensing when they add a new gem or package. And that can cost the company a lot
of money.

Just remember this.

> Unlicensed code is copyrighted code that you do not have the permission to use.

Recently, I found a very useful gem _(hah, a gem for solving issues with gems)_ called `license_finder`.
It's maintained by Pivotal and checks the licenses of all your dependencies. It works with
Python, Node, Go, and Java as well.

```shell
$ gem install license_finder
$ license_finder
........................................
Dependencies that need approval:
bundler, 1.12.5, MIT
minitest, 5.10.2, MIT
rake, 12.0.0, MIT
simplecov, 0.13.0, MIT
simplecov-html, 0.10.1, MIT
....
```

Tell `license_finder` which licenses you allow, then run it again to approve the dependencies.

```shell
$ license_finder whitelist add MIT
$ license_finder........................................
```

## Step 5: Upgrade gems carefully

My rule of thumb is to read the `CHANGELOG` and check for breaking API changes before
upgrading to a new major version.

Go to [RubyGems](https://rubygems.org/) and check when your version of the gem came out.
Even if you don't need the gem's new API or features yet, upgrade now to save yourself
some work later.

If another dependency conflicts with the new version, try upgrading that dependency as well.
If that doesn't work, make a note of what went wrong.

And finally, leave comments in the Gemfile so the next person doesn't have to go hunting
around the Internet to figure out why you're using a particular version. I know it's a bit
verbose, but it can be helpful. Here are a few examples from my Gemfile.

* `May 2017` – when this version came out.
* `May 2016 <- TODO: upgrade to 0.9+` – when this version came out and which version to try next.
* `# FIXME: upgrade to > 3.4.4 breaks permitted params: undefined method "wrap"` –
what broke when I tried to upgrade.
* `# NOTE: Gem "config" must be placed before "aws-sdk" and "typeform"` –
which gem has to load first.

## Step 6: Keep your Gemfile readable {#step-6-take-care-of-gemfile-readability}

Use consistent formatting, group dependencies in blocks instead of specifying the group
on each line, and split the Gemfile into sections.

```ruby
## Background jobs, queue ---------------------------

gem "daemons",                   "1.2.4" # Aug 2016
gem "delayed_job",               "4.1.3" # May 2017
gem "delayed_job_active_record", "4.1.2" # May 2017
gem "delayed_job_web",           "1.4"   # May 2017
gem "stomp",                     "1.4.4" # Jun 2017

## Logs, metrics -----------------------------------

gem "grape_logging",  "1.5.0"  # May 2017
gem "lograge",        "0.5.1"  # May 2017
gem "logstash-event", "1.2.02" # Sep 2013
```

Don't put new gems in random places in the file. Find your own way of organizing
dependencies and stick to it.

## Step 7: Think twice before adding a new gem {#step-7-think-more-when-you-introduce-a-new-gem}

Do you really need another gem to solve this problem? Maybe you can use the Ruby standard
library, a Rails feature, or a gem you already have. Yes, it might take you a bit longer,
but you won't have to add yet another dependency.
