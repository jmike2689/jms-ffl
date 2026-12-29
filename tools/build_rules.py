"""Generates database.rules.json. Firebase Realtime Database rules have no functions,
so the shared conditions are built here and pasted into each rule."""
import json

S = "root.child('sessions').child(auth.uid)"
AUTH = "auth != null"
COMMISH = (f"({AUTH} && {S}.child('commish/pin').exists() && "
           f"{S}.child('commish/pin').val() === root.child('secrets/commishPin').val())")
MYTEAM = f"{S}.child('team/teamId').val()"
TEAMOK = (f"({AUTH} && {S}.child('team/pin').exists() && "
          f"{S}.child('team/pin').val() === root.child('secrets/pins').child({MYTEAM} + '').val())")
SEASON = "root.child('seasons').child($year)"
DEADLINE = f"{SEASON}.child('keeperSettings/deadline').val()"
TURN = f"{SEASON}.child('draftState/turn')"
PICK_LOCK = "root.child('pickem').child($season).child('lock').child($week).val()"
TEAM_ID_RE = "$teamId.matches(/^([1-9]|1[0-2])$/)"

pick_rule = (
    f"{COMMISH} || ({TEAMOK}"
    f" && data.parent().child('teamId').val() === {MYTEAM}"
    f" && !data.exists() && newData.exists()"
    f" && root.child('league/paid').child({MYTEAM} + '').val() === true"
    f" && ({TURN}.child('active').val() === true || {TURN}.child('index').val() >= {SEASON}.child('draftState/totalPicks').val())"
    f" && {SEASON}.child('draftState/isVotingPhase').val() !== true"
    f" && data.parent().child('pickNumber').val() <= {TURN}.child('index').val() + 1)"
)
# Every drafted player must also be written to drafted/<playerId> in the same update.
# drafted/<playerId> can only be created once, which blocks double-drafting a player.
pick_validate = (
    "newData.hasChildren(['id', 'name', 'position']) && "
    "newData.parent().parent().parent().parent().child('drafted').child(newData.child('id').val()).val() + '' === $i"
)
turn_rule = (
    f"{COMMISH} || ({TEAMOK}"
    " && data.child('active').val() === true"
    f" && (newData.child('active').val() === true || newData.child('index').val() >= {SEASON}.child('draftState/totalPicks').val())"
    " && newData.child('index').val() > data.child('index').val()"
    f" && (newData.child('active').val() === false || (newData.child('deadline').val() <= now + ({SEASON}.child('draftState/defaultPickTime').val() * 1000) + 5000"
    f" && newData.child('deadline').val() >= now + ({SEASON}.child('draftState/defaultPickTime').val() * 1000) - 5000))"
    " && (newData.child('index').val() === data.child('index').val() + 1"
    " || newData.parent().child('picks').child((newData.child('index').val() - 1) + '').child('player').exists())"
    " && (now >= data.child('deadline').val() - 2000"
    " || newData.parent().child('picks').child(data.child('index').val() + '').child('player').exists()))"
)
turn_validate = "newData.hasChildren(['index', 'active']) && newData.child('index').isNumber()"
own_team_before_deadline = f"{TEAMOK} && {MYTEAM} + '' === $teamId && now < {DEADLINE}"

rules = {
    "rules": {
        ".read": False,
        ".write": False,

        # --- 2026 archive (legacy paths) ---
        "draftState": {
            ".read": True,
            # One-time cleanup: the commish can delete the old readable PIN list.
            "teamPins": {".write": f"{COMMISH} && !newData.exists()"},
        },
        "draftChat": {".read": True},

        # --- Logins ---
        "sessions": {
            "$uid": {
                ".read": "auth != null && auth.uid === $uid",
                "team": {
                    ".write": "auth != null && auth.uid === $uid",
                    ".validate": ("newData.hasChildren(['teamId', 'pin']) && newData.child('teamId').isNumber()"
                                  " && newData.child('pin').val() === newData.parent().parent().parent()"
                                  ".child('secrets/pins').child(newData.child('teamId').val() + '').val()"),
                },
                "commish": {
                    ".write": "auth != null && auth.uid === $uid",
                    ".validate": "newData.child('pin').isString() && newData.child('pin').val() === root.child('secrets/commishPin').val()",
                },
                "$other": {".validate": False},
            }
        },
        "secrets": {
            "pins": {
                "$teamId": {
                    ".write": (f"({AUTH} && !data.exists() && {TEAM_ID_RE}) || ({COMMISH} && !newData.exists())"),
                    ".validate": "newData.isString() && newData.val().matches(/^[0-9]{6,8}$/)",
                }
            },
            "commishPin": {
                ".write": f"{COMMISH} && newData.exists()",
                ".validate": "newData.isString() && newData.val().length >= 6",
            },
        },
        "pinStatus": {
            ".read": True,
            "$teamId": {
                ".write": (f"({AUTH} && newData.val() === true && newData.parent().parent().child('secrets/pins').child($teamId).exists())"
                           f" || ({COMMISH} && !newData.exists())"),
            },
        },

        # --- League-wide data (Season Hub) ---
        "league": {
            ".read": True,
            ".write": COMMISH,
            "proposals": {
                "$pid": {
                    ".write": (f"{COMMISH} || ({TEAMOK} && !data.exists()"
                               f" && newData.child('submitterTeamId').val() === {MYTEAM}"
                               " && newData.child('status').val() === 'pending' && !newData.child('votes').exists())"),
                    ".validate": ("newData.hasChildren(['title', 'description', 'submitterTeamId', 'status'])"
                                  " && newData.child('title').isString() && newData.child('title').val().length <= 120"
                                  " && newData.child('description').isString() && newData.child('description').val().length <= 5000"),
                    "votes": {
                        "$teamId": {
                            ".write": (f"{TEAMOK} && {MYTEAM} + '' === $teamId"
                                       " && root.child('league/votingOpen').val() === true"
                                       " && data.parent().parent().child('status').val() === 'approved'"),
                            ".validate": "newData.val() === 'approve' || newData.val() === 'reject'",
                        }
                    },
                }
            },
        },

        # --- Pick'em: managers pick matchup winners each week; picks lock at the week's first kickoff ---
        "pickem": {
            "$season": {
                "lock": {
                    ".read": True,
                    "$week": {
                        # A checked-in manager may set a missing lock (the site sets Thursday night by default); only the commish can change one.
                        ".write": (f"{COMMISH} || ({TEAMOK} && !data.exists() && newData.isNumber()"
                                   " && newData.val() > now && newData.val() < now + 691200000)"),
                        ".validate": "newData.isNumber() && $season.matches(/^20[0-9][0-9]$/) && $week.matches(/^([1-9]|1[0-9])$/)",
                    },
                },
                "picks": {
                    "$week": {
                        # Everyone's picks for a week are hidden until that week locks.
                        ".read": f"now >= {PICK_LOCK}",
                        "$voter": {
                            ".read": f"{TEAMOK} && {MYTEAM} + '' === $voter",
                            "$match": {
                                ".write": f"{TEAMOK} && {MYTEAM} + '' === $voter && now < {PICK_LOCK}",
                                ".validate": "newData.isNumber() && $match.matches(/^t[0-9]+-t[0-9]+$/)",
                            },
                        },
                    },
                },
            },
        },

        # --- Seasons (2027 and later) ---
        "seasons": {
            "$year": {
                "draftState": {
                    ".read": True,
                    ".write": COMMISH,
                    "picks": {"$i": {"player": {".write": pick_rule, ".validate": pick_validate}}},
                    "turn": {".write": turn_rule, ".validate": turn_validate},
                    "teams": {"$idx": {"name": {
                        ".write": f"{TEAMOK} && data.parent().child('id').val() === {MYTEAM}",
                        ".validate": "newData.isString() && newData.val().length > 0 && newData.val().length <= 40",
                    }}},
                },
                "drafted": {
                    ".read": True,
                    ".write": COMMISH,
                    "$pid": {".write": (f"{TEAMOK} && !data.exists() && newData.exists()"
                                        " && newData.parent().parent().child('draftState/picks').child(newData.val() + '').child('player/id').val() === $pid")},
                },
                "chat": {
                    ".read": True,
                    "$mid": {
                        ".write": f"{TEAMOK} && !data.exists() && newData.child('teamId').val() === {MYTEAM}",
                        ".validate": ("newData.hasChildren(['teamId', 'text', 'timestamp']) && newData.child('text').isString()"
                                      " && newData.child('text').val().length <= 500 && newData.child('timestamp').val() <= now + 60000"),
                    },
                },
                "keeperSettings": {".read": True, ".write": COMMISH},
                "keeperStatus": {".read": True, "$teamId": {".write": f"{COMMISH} || ({own_team_before_deadline})"}},
                # The commish can only clear a request, never create one (so they can't open a team's keepers on their own).
                "keeperRequests": {".read": True, "$teamId": {".write": f"({COMMISH} && !newData.exists()) || ({own_team_before_deadline})"}},
                "keepers": {
                    # After the deadline everyone can read every team's keepers (reads don't combine child rules, so this sits on the parent).
                    ".read": f"now > {DEADLINE}",
                    "$teamId": {
                        ".read": (f"({TEAMOK} && {MYTEAM} + '' === $teamId) || now > {DEADLINE}"
                                  f" || ({COMMISH} && {SEASON}.child('keeperRequests').child($teamId).val() === true)"),
                        ".write": (f"({own_team_before_deadline})"
                                   f" || ({COMMISH} && (now > {DEADLINE} || {SEASON}.child('keeperRequests').child($teamId).val() === true))"),
                    }
                },
            }
        },
    }
}

with open('database.rules.json', 'w') as f:
    json.dump(rules, f, indent=2)
print('ok', len(json.dumps(rules)))
