# Ανοίγει ο κωδικός (ERGOLAV_BACKUP_PASS) αυτό το αντίγραφο; Χωρίς να δείξει ή να γράψει τίποτα από μέσα. Το καλεί το setup.ps1.
export PASS="$ERGOLAV_BACKUP_PASS" MSYS2_ENV_CONV_EXCL=PASS
[ "$(openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:PASS < "$1" 2>/dev/null | gunzip 2>/dev/null | head -c 2)" = "--" ]
