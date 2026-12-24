-- Made-up PC Repair Tracker dump for tests (phpMyAdmin format). No real people.
-- Shapes match PCRT 1.3x: pc_owner is one row per computer, pc_wo one per repair.


INSERT INTO `custsource` (`custsourceid`, `thesource`, `sourceenabled`) VALUES
(1, 'Google Search', 1),
(2, 'Phone Book', 1),
(3, 'Unknown', 1),
(4, 'Existing Customer', 1);


INSERT INTO `pc_owner` (`pcid`, `pcname`, `pcphone`, `pcmake`, `pcemail`, `pcaddress`, `pcram`, `pcproc`, `pchd`, `pccond`, `pcserial`, `pcos`, `pcaddress2`, `pcstate`, `pccity`, `pczip`, `pccellphone`, `pcworkphone`, `pcextra`, `pcgroupid`, `custsourceid`, `prefcontact`, `pcnotes`, `pccompany`) VALUES
(101, 'Testy McTestface', '', 'Toshiba Satelite C655', 'Testy@Example.com', '1 Fake St', '4GB', 'Core i3', '500GB', 'Scuffed lid', 'SN-T-1', 'Windows 7', '', 'NY', 'Faketown', '10000', '(212) 555-0101', '', '', 0, 1, 'cell', 'Prefers texts', ''),
(102, 'Testy McTestface', '', 'Dell Optiplex 755', '', '', '2GB', 'Core 2 Duo', '160GB', '', 'SN-D-2', 'Windows XP', '', '', '', '', '1-212-555-0101', '', '', 0, 1, '', '', ''),
(103, 'Pat Example Jr', '212.555.0102', 'HP', 'not-an-email', '2 Fake Ave', '', '', '', '', '', '', 'Apt 3', 'NY', 'Faketown', '10001', '', '', '', 0, 2, 'phone', 'It''s a \"quoted\" note', 'Example Widgets LLC'),
(104, 'Solo', '', 'Kindle Fire', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', 0, 3, '', '', ''),
(105, '', '', 'Custom whitebox', '', '', '', '', '', '', '', '', '', '', '', '', '', '', '', 0, 0, '', '', '');


INSERT INTO `pc_wo` (`woid`, `pcid`, `probdesc`, `virusesfound`, `custnotes`, `technotes`, `dropdate`, `pickupdate`, `readydate`, `pcstatus`, `thepass`) VALUES
(1, 101, 'Runs slow, pop-ups\r\nwants data kept', 'Trojan.Fake', 'Call when done', 'Removed malware, updated', '2013-03-04 10:15:00', '2013-03-06 16:30:00', '2013-03-05 12:00:00', 5, 'hunter2'),
(2, 101, 'Screen cracked', '', '', 'Replaced LCD', '2014-01-10 09:00:00', '0000-00-00 00:00:00', '2014-01-12 15:00:00', 5, ''),
(3, 102, 'Will not boot', '', '', '', '2012-08-01 11:00:00', '2012-08-02 11:00:00', '2012-08-02 10:00:00', 5, ''),
(4, 103, 'Tune-up', '', '', '', '2013-07-20 14:00:00', '2013-07-21 14:00:00', '2013-07-21 13:00:00', 101, 'letmein'),
(5, 104, 'Will not charge', '', '', '', '2014-05-05 10:00:00', '2014-05-06 10:00:00', '2014-05-06 09:00:00', 5, ''),
(6, 999, 'Orphan repair', '', '', '', '2014-06-01 10:00:00', '2014-06-02 10:00:00', '2014-06-02 09:00:00', 5, '');


INSERT INTO `receipts` (`receipt_id`, `grandtotal`, `woid`, `ccnumber`) VALUES
(501, 89.99, '1', '1111'),
(502, 25, '1', ''),
(503, 120.5, '3,4', '');
