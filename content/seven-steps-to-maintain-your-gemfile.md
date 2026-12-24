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

If you work with Ruby, you use Bundler all the time, I believe. Bundler manages all the gems that
the application or library depends on. You just have to define them in the Gemfile and execute a proper
command for installing or updating your libraries. Sounds easy, right? But you, of course, know
that this is not 100% true for big projects or for projects where the team does releases frequently.

In most cases, the Gemfile grows fast, dependency definitions are scattered throughout the file, and
versions are not properly set, and so on and so forth. Have you ever had a problem with running `bundle update`
and getting a message about conflicting gems? Or found your hands tied for that same reason when a security patch for some gem
was released? I have this issue almost every time I start working
on an application which is already in active development or, even worse, has been abandoned for a while.

In this guide, I would like to share with you some steps for preventing such issues in
Gemfile-based applications. Most likely, Rails projects.

<!-- more -->

## Step 1: Use RVM or rbenv to have a uniform Ruby version across the team

Create `.ruby-version` and `.ruby-gemset` files for `RVM` with a specific version of Ruby and a gemset name.
Commit them to the revision control system. Use the same version on the continuous integration server
and in all environments. This action will stop your team members from introducing incompatible
and old dependencies.

## Step 2: Be aware of language vulnerabilities

Make checking [the Ruby security page](https://www.ruby-lang.org/en/security/) a part of your
maintenance process. Subscribe to the mailing list and immediately update Ruby when
new vulnerabilities are fixed.

## Step 3: Check for vulnerable versions in dependencies

[Bundler Audit](https://github.com/rubysec/bundler-audit) solves this problem for you.
Just execute `bundle-audit` and make sure that you get the following message: **No vulnerabilities found**.

Otherwise, all warnings must be fixed. Usually, this involves 2 major things:

* upgrading the vulnerable gem to the teeny version. You can find a bit more about Ruby versioning
policy [here](https://www.ruby-lang.org/en/news/2013/12/21/ruby-version-policy-changes-with-2-1-0/).
* replacing `http://` or `git://` in the repository URL with secure `https://`.

`bundle-audit` could run on the continuous integration server and fail your build or test run in case
of existing vulnerabilities.

## Step 4: Do a licensing audit

Living in the age of open-source software gives us the luxury of using tons of existing libraries and
being productive and focused on solving business problems. But most developers don't think
about legal aspects when they introduce a new gem or a package. And this could cost the company
a large amount of money.

Just remember:

> Unlicensed code is copyrighted code that you do not have the permission to use.

Recently, I found a very useful gem _(hah, a gem for solving issues with gems)_ called `license_finder`.
The tool is maintained by Pivotal and checks all dependencies for licenses. It works with Python,
Node, Go, and Java as well.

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

Specify the whitelist of allowed licenses and run `license_finder` again to approve dependencies:

```shell
$ license_finder whitelist add MIT
$ license_finder........................................
```

## Step 5: Upgrade gems carefully

The basic rule is that you shouldn't try to upgrade to major versions without reading the `CHANGELOG`
and being sure that there are no breaking API changes.

Go to [RubyGems](https://rubygems.org/) and check how old the dependency is. Even if you wouldn't
use the new API or features of the gem, upgrade it for the future.

If another dependency conflicts with the new version, try to upgrade that dependency as well.
Make notes if the process doesn't succeed.

And lastly, try to use annotations to let people know about maintainability without looking on
the Internet. I know it's too verbose, but it can be helpful. Some examples from my Gemfile:

* `May 2017` – release month.
* `May 2016 <- TODO: upgrade to 0.9+` – release month and the possibility of upgrading the gem.
* `# FIXME: upgrade to > 3.4.4 breaks permitted params: undefined method "wrap"` –
makes the team aware of upgrade issues.
* `# NOTE: Gem "config" must be placed before "aws-sdk" and "typeform"` –
notes the problem with loading dependencies.

## Step 6: Take care of Gemfile readability

Use consistent formatting, group dependencies with blocks instead of single-line definitions, and split all
dependencies into sections:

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

Just follow it. Don't put new gems in random places in the file. Find your own way of organizing
dependencies and just follow it.

## Step 7: Think more when you introduce a new gem

Ask yourself a question: do you really need a new gem for solving the problem? Maybe you can use
the Ruby standard library, a Rails feature, or an existing gem instead. Yes, it can cost you a bit more time,
but it won't bloat your dependencies.
