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

I was working on authentication for a media platform's CMS. I needed to sync just the editors'
accounts from Active Directory to Keycloak. The editors were scattered across several
organizational units, but they all belonged to the `CMS_EDITOR` group.

<!-- more -->

Keycloak's User Federation supports both Kerberos and LDAP. I used LDAP to pull the accounts
from our corporate directory.

Active Directory organizes entries in a tree. You'll come across the following components
in their distinguished names.

- `CN` = Common Name
- `OU` = Organizational Unit
- `DC` = Domain Component

You can find the full list in [Microsoft's official documentation](https://docs.microsoft.com/en-us/previous-versions/windows/desktop/ldap/distinguished-names).

The `Users DN` field in the LDAP provider settings tells Keycloak where in the tree
to start looking for users.

Let's say all our user accounts are under an organizational unit called `Main`.
Here's what I'd put in `Users DN`.

```text
OU=Main,DC=Orgname,DC=ru
```

Set `Search Scope` to `Subtree`, and Keycloak will look in `Main` and all the organizational
units below it. That works fine if you want everyone under `Main`.

In large organizations, though, the Active Directory structure can get quite messy.
Sometimes administrators manage to surprise even themselves.

So how was I supposed to get just the editors? If I picked one department, I'd miss the
editors in the others. If I searched all the departments, I'd get everybody else, too.

Fortunately, I could search all the departments and use `Custom User LDAP Filter`
to select just the members of `CMS_EDITOR`.

```text
(&(objectCategory=Person)(sAMAccountName=*)(|(memberOf=CN=CMS_EDITOR,OU=Security,OU=Groups,OU=Central,OU=Main,DC=Orgname,DC=ru)))
```

The `|` in the filter means _OR_. If I wanted to include CMS admins and guests, too,
I could just add a `memberOf` expression for each of those groups.
