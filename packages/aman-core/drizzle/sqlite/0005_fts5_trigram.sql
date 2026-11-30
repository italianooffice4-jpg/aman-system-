-- aman:requires-fts5
-- الموجة 2ج: جداول FTS5 (محتوى خارجي + trigram) ومحفزات المزامنة.
-- انحراف موثق عن المسودة §5.2: المُجزِّئ trigram لا unicode61 —
-- أثبت الـ Spike (docs/wave-2/sqlite-spike.md) أن unicode61-prefix
-- لا يطابق السلاسل الجزئية داخل الكلمة (مثل «حمد» داخل «محمد»)،
-- بينما trigram يطابق دلالات hay() كسلسلة جزئية تمامًا (C4).
-- المحفزات تُبقي الفهرس متزامنًا مع كل كتابة (بما فيها upsert
-- المرآة)؛ والتعبئة الأولية أدناه تفهرس الصفوف الموجودة.
CREATE VIRTUAL TABLE `employees_fts` USING fts5(`search_text`, content=`employees`, content_rowid=`rowid`, tokenize='trigram');--> statement-breakpoint
CREATE TRIGGER `employees_fts_ai` AFTER INSERT ON `employees` BEGIN
  INSERT INTO `employees_fts`(rowid, `search_text`) VALUES (new.rowid, new.search_text);
END;--> statement-breakpoint
CREATE TRIGGER `employees_fts_ad` AFTER DELETE ON `employees` BEGIN
  INSERT INTO `employees_fts`(`employees_fts`, rowid, `search_text`) VALUES ('delete', old.rowid, old.search_text);
END;--> statement-breakpoint
CREATE TRIGGER `employees_fts_au` AFTER UPDATE ON `employees` BEGIN
  INSERT INTO `employees_fts`(`employees_fts`, rowid, `search_text`) VALUES ('delete', old.rowid, old.search_text);
  INSERT INTO `employees_fts`(rowid, `search_text`) VALUES (new.rowid, new.search_text);
END;--> statement-breakpoint
CREATE VIRTUAL TABLE `companies_fts` USING fts5(`search_text`, content=`companies`, content_rowid=`rowid`, tokenize='trigram');--> statement-breakpoint
CREATE TRIGGER `companies_fts_ai` AFTER INSERT ON `companies` BEGIN
  INSERT INTO `companies_fts`(rowid, `search_text`) VALUES (new.rowid, new.search_text);
END;--> statement-breakpoint
CREATE TRIGGER `companies_fts_ad` AFTER DELETE ON `companies` BEGIN
  INSERT INTO `companies_fts`(`companies_fts`, rowid, `search_text`) VALUES ('delete', old.rowid, old.search_text);
END;--> statement-breakpoint
CREATE TRIGGER `companies_fts_au` AFTER UPDATE ON `companies` BEGIN
  INSERT INTO `companies_fts`(`companies_fts`, rowid, `search_text`) VALUES ('delete', old.rowid, old.search_text);
  INSERT INTO `companies_fts`(rowid, `search_text`) VALUES (new.rowid, new.search_text);
END;--> statement-breakpoint
CREATE VIRTUAL TABLE `entry_requests_fts` USING fts5(`search_text`, content=`entry_requests`, content_rowid=`rowid`, tokenize='trigram');--> statement-breakpoint
CREATE TRIGGER `entry_requests_fts_ai` AFTER INSERT ON `entry_requests` BEGIN
  INSERT INTO `entry_requests_fts`(rowid, `search_text`) VALUES (new.rowid, new.search_text);
END;--> statement-breakpoint
CREATE TRIGGER `entry_requests_fts_ad` AFTER DELETE ON `entry_requests` BEGIN
  INSERT INTO `entry_requests_fts`(`entry_requests_fts`, rowid, `search_text`) VALUES ('delete', old.rowid, old.search_text);
END;--> statement-breakpoint
CREATE TRIGGER `entry_requests_fts_au` AFTER UPDATE ON `entry_requests` BEGIN
  INSERT INTO `entry_requests_fts`(`entry_requests_fts`, rowid, `search_text`) VALUES ('delete', old.rowid, old.search_text);
  INSERT INTO `entry_requests_fts`(rowid, `search_text`) VALUES (new.rowid, new.search_text);
END;--> statement-breakpoint
CREATE VIRTUAL TABLE `vehicles_fts` USING fts5(`search_text`, content=`vehicles`, content_rowid=`rowid`, tokenize='trigram');--> statement-breakpoint
CREATE TRIGGER `vehicles_fts_ai` AFTER INSERT ON `vehicles` BEGIN
  INSERT INTO `vehicles_fts`(rowid, `search_text`) VALUES (new.rowid, new.search_text);
END;--> statement-breakpoint
CREATE TRIGGER `vehicles_fts_ad` AFTER DELETE ON `vehicles` BEGIN
  INSERT INTO `vehicles_fts`(`vehicles_fts`, rowid, `search_text`) VALUES ('delete', old.rowid, old.search_text);
END;--> statement-breakpoint
CREATE TRIGGER `vehicles_fts_au` AFTER UPDATE ON `vehicles` BEGIN
  INSERT INTO `vehicles_fts`(`vehicles_fts`, rowid, `search_text`) VALUES ('delete', old.rowid, old.search_text);
  INSERT INTO `vehicles_fts`(rowid, `search_text`) VALUES (new.rowid, new.search_text);
END;--> statement-breakpoint
CREATE VIRTUAL TABLE `tasks_fts` USING fts5(`search_text`, content=`tasks`, content_rowid=`rowid`, tokenize='trigram');--> statement-breakpoint
CREATE TRIGGER `tasks_fts_ai` AFTER INSERT ON `tasks` BEGIN
  INSERT INTO `tasks_fts`(rowid, `search_text`) VALUES (new.rowid, new.search_text);
END;--> statement-breakpoint
CREATE TRIGGER `tasks_fts_ad` AFTER DELETE ON `tasks` BEGIN
  INSERT INTO `tasks_fts`(`tasks_fts`, rowid, `search_text`) VALUES ('delete', old.rowid, old.search_text);
END;--> statement-breakpoint
CREATE TRIGGER `tasks_fts_au` AFTER UPDATE ON `tasks` BEGIN
  INSERT INTO `tasks_fts`(`tasks_fts`, rowid, `search_text`) VALUES ('delete', old.rowid, old.search_text);
  INSERT INTO `tasks_fts`(rowid, `search_text`) VALUES (new.rowid, new.search_text);
END;--> statement-breakpoint
INSERT INTO `employees_fts`(rowid, `search_text`) SELECT rowid, `search_text` FROM `employees` WHERE `search_text` IS NOT NULL;--> statement-breakpoint
INSERT INTO `companies_fts`(rowid, `search_text`) SELECT rowid, `search_text` FROM `companies` WHERE `search_text` IS NOT NULL;--> statement-breakpoint
INSERT INTO `entry_requests_fts`(rowid, `search_text`) SELECT rowid, `search_text` FROM `entry_requests` WHERE `search_text` IS NOT NULL;--> statement-breakpoint
INSERT INTO `vehicles_fts`(rowid, `search_text`) SELECT rowid, `search_text` FROM `vehicles` WHERE `search_text` IS NOT NULL;--> statement-breakpoint
INSERT INTO `tasks_fts`(rowid, `search_text`) SELECT rowid, `search_text` FROM `tasks` WHERE `search_text` IS NOT NULL;
