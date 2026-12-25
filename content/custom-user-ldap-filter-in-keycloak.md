+++
title = "Synchronizing Users from LDAP with Keycloak Using AD Filters"
description = "Keycloak lets you set a custom LDAP user filter in User Federation to select a subset of the accounts in Active Directory."
date = 2023-09-23
draft = false

[taxonomies]
tags = ["keycloak", "ldap", "active-directory", "identity-access-management"]

[extra]
keywords = "keycloak, ldap, active-directory, identity-access-management"
kind = "note"
static_thumbnail = "/images/social-custom-user-ldap-filter-in-keycloak.png"

+++

One of the ways to synchronize users from a third-party provider with Keycloak is to use a mechanism
called User Federation. It supports both Kerberos and LDAP. With LDAP, you can pull user entries
from your corporate directory. However, if your organization is big enough to have a complex
structure and there are a lot of users in the directory, it can be quite a challenge to pull
just the accounts you need, especially if they belong to different organizational units.

<!-- more -->

For example, Active Directory organizes entries in a tree. You'll come across the following
components in their distinguished names.

- `CN` = Common Name
- `OU` = Organizational Unit
- `DC` = Domain Component

You can find the full list in [Microsoft's official documentation](https://docs.microsoft.com/en-us/previous-versions/windows/desktop/ldap/distinguished-names).

When configuring an LDAP provider in Keycloak, you need to specify a User DN.
This distinguished name tells Keycloak where in the directory tree to start looking for users.
So we need to know how to construct the User DN.

The simplest thing an Active Directory administrator can do is put all the user accounts
under one organizational unit. Let's say ours is called `Main`.

```text
OU=Main,DC=Orgname,DC=ru
```

Even if your organizational unit has a complex structure, it's still relatively easy for Keycloak
to find user entries inside it — just set `Search Scope` to `Subtree` when configuring User Federation.
In large organizations, though, the Active Directory structure can get quite messy.
Sometimes administrators manage to surprise even themselves.
How about putting users in different organizational units and then making them all members
of the same group?

This is what I encountered while working on corporate user authentication for a media platform's CMS.
The editors all belonged to a group whose common name was `CMS_EDITOR`. So I couldn't just
specify a User DN as in the example above and get only the editors. Fortunately, Keycloak
lets you specify a filter for Active Directory.
In my case, writing a filter to select all the members of the `CMS_EDITOR` group was enough to
solve the problem.

```text
(&(objectCategory=Person)(sAMAccountName=*)(|(memberOf=CN=CMS_EDITOR,OU=Security,OU=Groups,OU=Central,OU=Main,DC=Orgname,DC=ru)))
```

Moreover, the `Custom User LDAP Filter` setting in Keycloak supports logical operators like
_OR_ (`|`), so I could add more `memberOf` expressions to find the editorial staff as well as
CMS admins, guests, etc.
