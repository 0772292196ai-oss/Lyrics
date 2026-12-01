# decisions

- אימות ID: ה-oEmbed הישיר של youtube.com נחסם ע"י מסנן נתיב (403 HTML). verify_youtube.py מנסה ישיר ונופל ל-noembed.com (פרוקסי oEmbed). נרשם בשדה verified.
- ארכיטקטורה: ספי קטלוג דרך _dev/specs/*.tsv -> tools/build_shard.py -> data/shards -> merge_shards.py -> data/catalog.json
