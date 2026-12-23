#!/usr/bin/env python3
"""
Step 3: Translate all 479 SKUs to accurate retail English,
generate js/default-data.js for the PWA,
and produce printable bilingual exports:
  1) exports/MBS26-A-9M_PO_Master_Bilingual.xlsx (with embedded thumbnails + 21 branches + print setup)
  2) exports/MBS26-A-9M_PO_Printable_A4.html (standalone A4 printable bilingual PO catalog)
  3) exports/MBS26-A-9M_PO_Data.json (final structured dataset)
"""
import html as html_lib
import json
import re
from pathlib import Path

import openpyxl
from openpyxl.drawing.image import Image as XLImage
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter

APP_DIR = Path(r"D:\CHINA PO SOFTCOPY LBS\china-po-app")
EXPORT_DIR = APP_DIR / "exports"
JS_DIR = APP_DIR / "js"
JS_DIR.mkdir(parents=True, exist_ok=True)

DEFAULT_BRANCHES = [
    "MBS WORLD",
    "SEMAMBU",
    "LIMBONG",
    "CHUKAI",
    "PEKAN",
    "MENTAKAB",
    "TEMERLOH",
    "TEMERLOH2",
    "JERANTUT",
    "BERA",
    "JENGKA",
    "JENGKA2",
    "MARAN",
    "MUADZAM",
    "ROMPIN",
    "RAUB",
    "LIPIS",
    "BENTONG",
    "DUNGUN",
    "SEGAMAT",
    "TRG AUSTIN",
]

# Exact translations for specific full strings
EXACT_EN = {
    # BATE
    "铝合金直尺15cm": "Aluminum Alloy Straight Ruler 15cm",
    "铝合金直尺20cm": "Aluminum Alloy Straight Ruler 20cm",
    "铝合金折叠尺": "Aluminum Alloy Folding Ruler 30cm",
    "流沙折叠尺": "Quicksand Glitter Folding Ruler 30cm",
    "折叠尺": "Folding Ruler",
    "卡通直尺": "Cartoon Straight Ruler",
    "圆规": "Geometry Compass",
    "单孔卷笔刀": "Single-Hole Pencil Sharpener",
    "双孔卷笔刀": "Double-Hole Pencil Sharpener",
    "双孔卷笔刀+橡皮擦": "Double-Hole Pencil Sharpener + Eraser",
    "卷笔刀3合1": "3-in-1 Pencil Sharpener",
    "卷笔刀吸卡": "Blister-Card Pencil Sharpener",
    "卷笔刀桶装": "Tub-Pack Pencil Sharpener",
    "削笔机": "Desktop Mechanical Pencil Sharpener",
    "笔刷 蓝色平头": "Paint Brush Set - Blue Flat Tip",
    "笔刷 蓝色尖头": "Paint Brush Set - Blue Pointed Tip",
    "笔刷 白色平头": "Paint Brush Set - White Flat Tip",
    "笔刷 白色尖头": "Paint Brush Set - White Pointed Tip",
    "笔刷 混": "Assorted Paint Brush Set",
    "丙烯马克笔36色": "Acrylic Marker Pen 36 Colors",
    "丙烯马克笔48色": "Acrylic Marker Pen 48 Colors",
    "丙烯马克笔60色": "Acrylic Marker Pen 60 Colors",
    "荧光笔": "Highlighter Pen",
    "直液式荧光笔": "Liquid Ink Highlighter Pen",
    "可擦荧光笔": "Erasable Highlighter Pen",
    "金属荧光笔": "Metallic Highlighter Pen",
    "金属荧光笔4色": "Metallic Highlighter Pen 4 Colors",
    "金属荧光笔6色": "Metallic Highlighter Pen 6 Colors",
    "闪银软笔4色": "Glitter Silver Brush Pen 4 Colors",
    "闪银软笔6色": "Glitter Silver Brush Pen 6 Colors",
    "闪光笔4色": "Glitter Gel Pen 4 Colors",
    "闪光笔8色": "Glitter Gel Pen 8 Colors",
    "闪光笔10色": "Glitter Gel Pen 10 Colors",
    "勾线笔6支": "Fine Liner Outlining Pen 6pcs",
    "3色圆珠笔": "3-Color Retractable Ballpoint Pen",
    "点点胶": "Dot Adhesive Tape Runner",
    "平面胶": "Flat Adhesive Tape Runner",
    "修正带": "Correction Tape",
    "双头修正带": "Dual-Head Correction Tape",
    "KZ-36045": "Stationery Item KZ-36045",
    # DEPAI notebooks
    "A12-5新": "A12-5 Mini Notebook (New)",
    "A12-8新": "A12-8 Mini Notebook (New)",
    "A7-777-1百变小熊": "A7 Notebook - Transforming Bear (A7-777-1)",
    "A7-106-1果味萌友": "A7 Notebook - Fruity Cute Friends (A7-106-1)",
    "侧翻A7-003-1空白": "Side-Flip A7 Blank Notebook (A7-003-1)",
    "A7-001上翻横线": "Top-Flip A7 Lined Notebook (A7-001)",
    "A7-777-3 猫爪苹果派": "A7 Notebook - Cat Paw Apple Pie (A7-777-3)",
    "A7-666-112悠闲时光": "A7 Notebook - Leisure Time (A7-666-112)",
    "A7-666-102HAPPY KINNY": "A7 Notebook - Happy Kinny (A7-666-102)",
    "A7-666-111苹果猫猫": "A7 Notebook - Apple Kitty (A7-666-111)",
    "A7-666-104速写小猫": "A7 Notebook - Sketch Kitten (A7-666-104)",
    "A7-106-3软喵闲趣": "A7 Notebook - Soft Meow Leisure (A7-106-3)",
    "888-60美式熊尼": "Notebook - American Bear (888-60)",
    "111-45你好卡迪熊": "Notebook - Hello Cadi Bear (111-45)",
    "111-39卡皮巴拉": "Notebook - Capybara (111-39)",
    "A7-1288-39兰迪菲斯": "A7 Notebook - Randy Face (A7-1288-39)",
    "A7-1288-44涂涂画报": "A7 Notebook - Doodle Pictorial (A7-1288-44)",
    "A7-1288-45心愿笔记": "A7 Notebook - Wish Notes (A7-1288-45)",
    "A7-1288-43小趣味": "A7 Notebook - Little Fun (A7-1288-43)",
    "A7-1288-41小熊的幸福生活": "A7 Notebook - Bear's Happy Life (A7-1288-41)",
    "A7-1288-40HAPPY KINNY": "A7 Notebook - Happy Kinny (A7-1288-40)",
    "A7-994-13海滨假日": "A7 Notebook - Seaside Holiday (A7-994-13)",
    "A7-0487-51晚安好梦": "A7 Notebook - Good Night Sweet Dream (A7-0487-51)",
    "A7-0487-52快乐小黑": "A7 Notebook - Happy Little Black Cat (A7-0487-52)",
    "A7-0487-53甜蜜聚会": "A7 Notebook - Sweet Party (A7-0487-53)",
    "32K1008-76蓝纹苹果": "32K Notebook - Blue Stripe Apple (32K1008-76)",
    "32K1008-77猫咪小食": "32K Notebook - Kitty Snacks (32K1008-77)",
    "32K1008-80晚安曲": "32K Notebook - Lullaby (32K1008-80)",
    "50K1008-80晚安曲": "50K Notebook - Lullaby (50K1008-80)",
    "50K1008-77猫咪小食": "50K Notebook - Kitty Snacks (50K1008-77)",
    "50K1008-76蓝纹苹果": "50K Notebook - Blue Stripe Apple (50K1008-76)",
    "50K1006-92萌物信使": "50K Notebook - Cute Messenger (50K1006-92)",
    "50K1006-93甜蜜聚会": "50K Notebook - Sweet Party (50K1006-93)",
    "50K1006-94面包制造局": "50K Notebook - Bread Bakery (50K1006-94)",
    "50K1006-95心愿笔记": "50K Notebook - Wish Notes (50K1006-95)",
    "A5-6001-8 KITTY&BUNNY": "A5 Notebook - Kitty & Bunny (A5-6001-8)",
    "A5-6001-6缤纷花园": "A5 Notebook - Colorful Garden (A5-6001-6)",
    "A5-6001-9夏日清爽": "A5 Notebook - Cool Summer (A5-6001-9)",
    "A5-6001-1海之秘语": "A5 Notebook - Secret of the Sea (A5-6001-1)",
    "A5-6000-49-1励志画笔": "A5 Notebook - Inspiring Brush (A5-6000-49-1)",
    "A6-6000-49叶疏枝落": "A6 Notebook - Autumn Leaves (A6-6000-49)",
    "A6-6000-49-1励志画笔": "A6 Notebook - Inspiring Brush (A6-6000-49-1)",
    "A6-6000-51缤纷花卉": "A6 Notebook - Colorful Flowers (A6-6000-51)",
    "德派A6-9000绑带本": "Depai A6 Elastic-Band Notebook (A6-9000)",
    "德派A7-9000绑带本": "Depai A7 Elastic-Band Notebook (A7-9000)",
    "德派25-89半圆银扣": "Depai Half-Round Silver Clasp Notebook (25-89)",
    "25-105竖纹软皮": "Vertical Ribbed Soft PU Leather Notebook (25-105)",
    "25-98磁铁圆扣": "Magnetic Round Clasp Notebook (25-98)",
    # HAPFULLING
    "A5 烫金 笔记本": "A5 Gold Foil Spiral Notebook",
    "A5 烫银 笔记本": "A5 Silver Foil Spiral Notebook",
    "A5 硬壳 笔记本": "A5 Hardcover Spiral Notebook",
    "A5硬壳 笔记本": "A5 Hardcover Spiral Notebook",
    "A5 UV 笔记本": "A5 UV Embossed Spiral Notebook",
    "A6侧翻本 笔记本": "A6 Side-Flip Spiral Notebook",
    "A6 上翻本 笔记本": "A6 Top-Flip Spiral Notebook",
    "A8 上翻 笔记本": "A8 Mini Top-Flip Spiral Notebook",
    "礼盒款 笔记本": "A5 Notebook Gift Box Set",
    # JIA QI
    "液晶写字板": "LCD Writing Tablet",
    "写字板": "Writing Drawing Board",
    "发光板": "LED Glowing Drawing Board",
    "木头拼图": "Wooden Jigsaw Puzzle",
    "数字拼图": "Number Wooden Puzzle",
    "英文拼图": "Alphabet English Wooden Puzzle",
    "算盘": "Kids Counting Abacus",
    # DELIGAO
    "JM-1709": "Jermey Glitter Origami Paper Pack (JM-1709)",
    "JM-1572": "Jermey Craft Origami Paper Pack (JM-1572)",
    "JM-4396 6张": "Jermey Craft Paper 6-Sheet Pack (JM-4396)",
    "JM-3171 5张": "Jermey Craft Paper 5-Sheet Pack (JM-3171)",
    "JM-0310 5张": "Jermey Craft Paper 5-Sheet Pack (JM-0310)",
    "JM-4621": "Jermey Craft Paper Pack (JM-4621)",
    "JM-4620": "Jermey Craft Paper Pack (JM-4620)",
    "圆球": "Jelly Squish Stress Ball (Round)",
    "金粉方块": "Glitter Cube Squishy Stress Toy",
    "雪花方块": "Snowflake Cube Squishy Stress Toy",
    "普通小包子": "Steamed Bun Squishy Stress Toy",
    "金粉小包子": "Glitter Steamed Bun Squishy Toy",
    "曲奇饼干": "Cookie Biscuit Squishy Stress Toy",
    "盒装鸡蛋2个": "Boxed Egg Squishy Toy (2pcs/Box)",
    "甜甜圈": "Donut Squishy Stress Toy",
    "毛刺球": "Spiky Squishy Stress Ball",
    "金粉网球": "Glitter Mesh Squishy Ball",
    "金条": "Gold Bar Squishy Stress Toy",
    "奶酪": "Cheese Block Squishy Stress Toy",
    # FU AI LE
    "909网球": "909 Tennis Ball",
    "105泡壳羽毛球": "105 Blister-Pack Badminton Shuttlecock",
    "6个装ABS乒乓球": "ABS Table Tennis Balls (6pcs/Pack)",
    "12个装ABS乒乓球": "ABS Table Tennis Balls (12pcs/Pack)",
    "801羽毛球": "801 Badminton Shuttlecock Tube",
    "802羽毛球": "802 Badminton Shuttlecock Tube",
    "804羽毛球": "804 Badminton Shuttlecock Tube",
    "白色3个装透明桶装塑料球": "White Plastic Table Tennis Balls (3pcs Clear Tube)",
    "彩色3个装透明桶装塑料球": "Assorted Color Plastic Balls (3pcs Clear Tube)",
    "666羽拍": "666 Badminton Racket Set",
    "550羽拍": "550 Badminton Racket Set",
    "007羽拍": "007 Badminton Racket Set",
    "508羽拍": "508 Badminton Racket Set",
    "60个装ABS桶装乒乓球白色": "White ABS Table Tennis Balls (60pcs Tub)",
    "60个装ABS桶装乒乓球黄色": "Yellow ABS Table Tennis Balls (60pcs Tub)",
    # DA FENG TOY
    "6621鸭子手压风扇泡泡棒": "6621 Duck Hand-Press Fan Bubble Wand",
    "6623独角兽手压风扇泡泡棒": "6623 Unicorn Hand-Press Fan Bubble Wand",
    "英文版BP-77男女款混装拼图": "English Edition BP-77 Boys & Girls Assorted Puzzle",
    "2378恐龙拨浪鼓泡泡棒": "2378 Dinosaur Rattle Bubble Wand",
    "2371黄鸭拨浪鼓泡泡棒": "2371 Yellow Duck Rattle Bubble Wand",
    "2586BT-D12复仇": "2586BT-D12 Avengers Toy Set",
    "2586BT-O12三丽鸥": "2586BT-O12 Sanrio Toy Set",
    "2586BN-N12猎魔女团": "2586BN-N12 Demon Hunters Girl Group Toy Set",
    "2586BN-D12蜘蛛侠": "2586BN-D12 Spider-Man Toy Set",
    # MING YUE
    "极简.能量盒": "Minimalist Energy Pencil Case (Oxford Cloth)",
    "轻简.能量盒": "Light Minimalist Energy Pencil Case",
    "水星纪-双拉链多功能笔袋": "Mercury Era Dual-Zipper Multi-Function Pencil Bag",
    "有壹点甜-圆桶笔袋": "A Little Sweet Cylinder Pencil Bag",
    "A+学霸-多功能笔袋": "A+ Top Student Multi-Function Pencil Bag",
    "有壹点甜-多功能笔盒": "A Little Sweet Multi-Function Pencil Box",
    "日光UP-多功能笔袋": "Sunlight UP Multi-Function Pencil Bag",
    "点点星甜-大容量笔袋": "Starry Sweet Large-Capacity Pencil Bag",
    # ODEMEI
    "9936D黑 办公中性笔大容量(1.0)": "9936D Black Large-Capacity Office Gel Pen (1.0mm)",
    "M6136-12色勾线笔(荧光笔188)": "M6136 12-Color Outline / Highlighter Pen",
    "M6132*12色(荧光笔188)": "M6132 12-Color Highlighter Pen",
    "95181黑 95系列PVC239中性笔": "95181 Black 95-Series Gel Pen (PVC239)",
    "M6131-12色丙烯马克笔": "M6131 12-Color Acrylic Marker Pen",
    "M6131-18色丙烯马克笔": "M6131 18-Color Acrylic Marker Pen",
    "M6131-24色丙烯马克笔": "M6131 24-Color Acrylic Marker Pen",
    "M6131-36色丙烯马克笔": "M6131 36-Color Acrylic Marker Pen",
    "M6250-12色蜡笔(238)": "M6250 12-Color Crayon Set",
    # HIPPO DAHEMA
    "沙滩玩具": "Beach Sand Toy Set",
    "沙滩玩具 (网袋)": "Beach Sand Toy Set (Mesh Bag)",
    "不锈钢管铲子 (网袋)": "Stainless Steel Tube Beach Shovel (Mesh Bag)",
    "沙滩船套装7pcs (网袋吊卡)": "Beach Boat Sand Toy Set 7pcs (Mesh Bag w/ Header)",
    "沙滩船载鳄鱼套装 (网袋)": "Beach Boat & Crocodile Sand Toy Set (Mesh Bag)",
    "大号网鸭 (网袋)": "Large Duck Beach Toy (Mesh Bag)",
    "6只农场动物 (PVC袋+卡头)": "6pcs Farm Animal Figures Set (PVC Header Bag)",
    "6只野生动物 两款混装 (PVC袋+卡头)": "6pcs Wild Animal Figures Assorted 2 Styles (PVC Bag)",
    "PVC恐龙霸王龙三角龙甲龙套装6PCS (PVC卡头袋)": "PVC Dinosaur Figures Set 6pcs - T-Rex/Triceratops (PVC Bag)",
    "PVC海洋动物鲸鱼海豹海龟套装5PCS (PVC卡头袋)": "PVC Sea Animals Set 5pcs - Whale/Seal/Turtle (PVC Bag)",
    "PVC海洋动物鲸鱼海龟龙虾套装7PCS (PVC卡头袋)": "PVC Sea Animals Set 7pcs - Whale/Turtle/Lobster (PVC Bag)",
    "PVC海洋动物鲸鱼海象虎鱼套装8PCS (PVC卡头袋)": "PVC Sea Animals Set 8pcs - Whale/Walrus/Fish (PVC Bag)",
    "仿真水果套装10块 (网袋)": "Pretend Play Cuttable Fruit Set 10pcs (Mesh Bag)",
    "仿真蔬菜套装10块 (网袋)": "Pretend Play Cuttable Vegetable Set 10pcs (Mesh Bag)",
    "仿真蔬菜套装16块 (网袋)": "Pretend Play Cuttable Vegetable Set 16pcs (Mesh Bag)",
    "剥皮水果（13件套） (开窗盒)": "Peelable Pretend Fruit Set 13pcs (Window Box)",
    "海洋钓鱼（11件套） (开窗盒)": "Ocean Fishing Toy Game 11pcs (Window Box)",
    "12粒鸡蛋(网袋) (网袋)": "Pretend Play 12 Eggs Set (Mesh Bag)",
    "汉堡套餐 (PVC盒)": "Pretend Burger Meal Toy Set (PVC Box)",
    "热狗汉堡套装 (手提袋)": "Pretend Hot Dog & Burger Toy Set (Carry Bag)",
    "工程车车 (PVC卡头袋)": "Engineering Construction Vehicle Toy (PVC Header Bag)",
    "滑行工程车 (PVC卡头袋)": "Friction-Powered Construction Truck Toy (PVC Header Bag)",
    # 晨霞文体 Hello Kitty / Sanrio / Zhangwo
    "一正YZ880905凯蒂猫款便利贴": "Yizheng Hello Kitty Sticky Notes (YZ880905)",
    "YZ881203凯蒂猫款折叠尺": "Hello Kitty Folding Ruler (YZ881203)",
    "一正YZ880906凯蒂猫款便利贴": "Yizheng Hello Kitty Sticky Notes (YZ880906)",
    "YZ881190凯蒂猫款橡皮擦": "Hello Kitty Eraser (YZ881190)",
    "YZ881198凯蒂猫款秘密隐形笔": "Hello Kitty Invisible Ink Secret Pen (YZ881198)",
    "YZ881219凯蒂猫款双面点点胶": "Hello Kitty Double-Sided Dot Tape Runner (YZ881219)",
    "YZ881121凯蒂猫款笔式修正带": "Hello Kitty Pen-Style Correction Tape (YZ881121)",
    "一正YZ880797凯蒂猫款线圈本": "Yizheng Hello Kitty Spiral Notebook (YZ880797)",
    "一正YZ880777凯蒂猫款A5精装本": "Yizheng Hello Kitty A5 Hardcover Notebook (YZ880777)",
    "YZ881202凯蒂猫款折叠尺": "Hello Kitty Folding Ruler (YZ881202)",
    "一正YZ880670凯蒂猫款无线胶装本（B5）": "Yizheng Hello Kitty B5 Glued Notebook (YZ880670)",
    "一正YZ880672凯蒂猫款胶装本（A6）": "Yizheng Hello Kitty A6 Glued Notebook (YZ880672)",
    "YZ881199三丽鸥家族系列-凯蒂猫款-秘密隐形笔": "Sanrio Hello Kitty Invisible Ink Secret Pen (YZ881199)",
    "一正YZ880805凯蒂猫款笔袋": "Yizheng Hello Kitty Pencil Bag (YZ880805)",
    "一正YZ880802凯蒂猫款笔袋": "Yizheng Hello Kitty Pencil Bag (YZ880802)",
    "一正YZ880832凯蒂猫款线圈本": "Yizheng Hello Kitty Spiral Notebook (YZ880832)",
    "一正YZ880780凯蒂猫款线圈本": "Yizheng Hello Kitty Spiral Notebook (YZ880780)",
    "一正YZ880673凯蒂猫款拍纸本（A6)": "Yizheng Hello Kitty A6 Tear-Off Memo Pad (YZ880673)",
    "一正YZ880587凯蒂猫款-A6胶装本": "Yizheng Hello Kitty A6 Glued Notebook (YZ880587)",
    "一正YZ880721大耳狗款修正带": "Yizheng Cinnamoroll Correction Tape (YZ880721)",
    "YZ881028凯迪猫款水晶滴胶贴": "Hello Kitty Crystal Epoxy Stickers (YZ881028)",
    "YZ880961凯迪猫款方形便利贴大号": "Hello Kitty Large Square Sticky Notes (YZ880961)",
    "YZ880962凯迪猫款异形便利贴": "Hello Kitty Die-Cut Shaped Sticky Notes (YZ880962)",
    "一正TH991535暹罗猫修正带": "Yizheng Siamese Cat Correction Tape (TH991535)",
    "一正TH991536暹罗猫修正带&点点胶二合一": "Yizheng Siamese Cat 2-in-1 Correction Tape & Dot Glue (TH991536)",
    "一正8390库洛米隐形笔": "Yizheng Kuromi Invisible Ink Pen (8390)",
    "一正YZ880196三丽鸥家族系列-酷洛米款-尺子橡皮擦": "Sanrio Kuromi Ruler & Eraser Set (YZ880196)",
    "一正880366凯蒂猫款造型修正带": "Yizheng Hello Kitty Shaped Correction Tape (880366)",
    "一正YZ880060三丽鸥家族系列-酷洛米款-樱花推拉橡皮擦": "Sanrio Kuromi Sakura Push-Pull Eraser (YZ880060)",
    "yz8662隐形中性笔": "Invisible Ink Gel Pen (YZ8662)",
    "一正YZ880037美乐蒂卷笔刀": "Yizheng My Melody Pencil Sharpener (YZ880037)",
    "一正YZ880038酷洛米款卷笔刀": "Yizheng Kuromi Pencil Sharpener (YZ880038)",
    "YZ881026凯蒂猫款固体胶8克": "Hello Kitty Glue Stick 8g (YZ881026)",
    "YZ880957凯蒂猫款胶装本A5": "Hello Kitty A5 Glued Notebook (YZ880957)",
    "YZ881013凯迪猫款活页口袋本": "Hello Kitty Loose-Leaf Pocket Notebook (YZ881013)",
    "掌握GMM22301-12色软头丙烯马克笔-PET手提盒装": "Zhangwo 12-Color Brush-Tip Acrylic Markers - PET Carry Box (GMM22301)",
    "掌握GMM22302-24色软头丙烯马克笔-PET手提盒装": "Zhangwo 24-Color Brush-Tip Acrylic Markers - PET Carry Box (GMM22302)",
    "掌握GMM9203-12软头爆闪马克笔": "Zhangwo 12-Color Glitter Brush-Tip Markers (GMM9203)",
    "掌握GMM9203-24软头爆闪马克笔": "Zhangwo 24-Color Glitter Brush-Tip Markers (GMM9203)",
    "掌握GMM9203-36软头爆闪马克笔": "Zhangwo 36-Color Glitter Brush-Tip Markers (GMM9203)",
    "掌握GMM9503-12三角杆丙烯马克笔": "Zhangwo 12-Color Triangular Acrylic Markers (GMM9503)",
    "掌握GMM9503-24三角杆丙烯马克笔": "Zhangwo 24-Color Triangular Acrylic Markers (GMM9503)",
    "掌握GMM9503-36三角杆丙烯马克笔": "Zhangwo 36-Color Triangular Acrylic Markers (GMM9503)",
    "YZ881220凯蒂猫款双面点点胶": "Hello Kitty Double-Sided Dot Tape Runner (YZ881220)",
    "一正YZ9826三丽鸥美乐蒂夜光泡泡贴纸": "Sanrio My Melody Glow-in-Dark Puffy Stickers (YZ9826)",
    # HARBIN Slime
    "恋尚泥 糖心布丁": "Lianshangni Slime - Molten Pudding (LS1052)",
    "恋尚泥 马上幸福(云朵)": "Lianshangni Cloud Slime - Instant Happiness (LS0376)",
    "恋尚泥 拉布泡泡泥 (LS0413)": "Lianshangni Bubble Slime - Labu (LS0413)",
    "恋尚泥 草莓甜心 (LS0413)": "Lianshangni Slime - Strawberry Sweetheart (LS0413)",
    "恋尚泥 灵动萌宠": "Lianshangni Slime - Cute Pets (LS1304)",
    "恋尚泥 呆萌大嘴怪(透闪)": "Lianshangni Clear Glitter Slime - Cute Monster (LS2042)",
    "恋尚泥 梦幻星河(夜光) (LS2035)": "Lianshangni Glow-in-Dark Galaxy Slime (LS2035)",
    "恋尚泥 珠光液态玻璃泥": "Lianshangni Pearl Liquid Glass Slime (LS0918)",
    "恋尚泥 梦幻星河(云朵) (LS2035)": "Lianshangni Cloud Galaxy Slime (LS2035)",
    "恋尚泥 小手提小菜一碟": "Lianshangni Mini Carry Basket Food Slime (LS1007)",
    "恋尚泥 小动物派对 (LS1069)": "Lianshangni Slime - Little Animal Party (LS1069)",
    "恋尚泥 水果泡芙塔 (LS1069)": "Lianshangni Slime - Fruit Cream Puff Tower (LS1069)",
    # XILAMI Squishy Ball
    "6cm 常规足球捏捏球 (55个/桶)": "6cm Classic Soccer PU Squishy Ball (55pcs/Tub)",
    "6cm 环保月亮球 (55个/桶)": "6cm Eco Moon Bounce Ball (55pcs/Tub)",
    "6cm 足球网球棒球捏捏球": "6cm Soccer/Tennis/Baseball Assorted PU Ball",
    "6cm 小黄鸭捏捏球": "6cm Yellow Duck PU Squishy Ball",
    "6cm 卡皮巴拉捏捏球": "6cm Capybara PU Squishy Ball",
    "6cm 新款鸭子捏捏球": "6cm New Style Duck PU Squishy Ball",
    "9cm 大黄鸭捏捏球 (16个/桶)": "9cm Big Yellow Duck PU Squishy Ball (16pcs/Tub)",
    "9cm 新款鸭子捏捏球 (16个/桶)": "9cm New Style Duck PU Squishy Ball (16pcs/Tub)",
    "9cm 常规足球捏捏球 (16个/桶)": "9cm Classic Soccer PU Squishy Ball (16pcs/Tub)",
    "6cm 绑腕球 足球网棒 (1盒12个/32盒箱)": "6cm Wrist Return Ball - Sports Assorted (12pcs/Box)",
    "6cm 绑腕球 六色月亮球 (1盒12个/32盒箱)": "6cm Wrist Return Ball - 6-Color Moon Ball (12pcs/Box)",
    # ZAO RI Bag
    "早日书包 冰雪/蜘蛛侠/美国队长 14寸": "School Backpack 14\" - Frozen / Spider-Man / Captain America",
    "早日书包 6图款式": "School Backpack - 6 Assorted Prints",
    "早日书包 冰雪/蜘蛛侠/库洛米/奥特曼": "School Backpack - Frozen / Spider-Man / Kuromi / Ultraman",
    "早日书包 6图款式 (¥20)": "School Backpack - 6 Assorted Prints (Series B)",
    "早日书包 混色款": "School Backpack - Mixed Colors",
    "早日书包 6图款式 (¥27)": "School Backpack - 6 Assorted Prints (Series C)",
    "早日书包 3图款式": "School Backpack - 3 Assorted Prints",
    "早日书包 3色款式": "School Backpack - 3 Assorted Colors",
    "早日书包 米白/粉/灰": "School Backpack - Cream / Pink / Grey",
    # ZHI XIANG
    "FX7330 三阶魔方": "3x3 Magic Cube (FX7330)",
    "FX7423 三阶碳纤维魔方": "3x3 Carbon Fiber Magic Cube (FX7423)",
    "HF-140C 双镀陀螺": "Double-Plated Spinning Top (HF-140C)",
    "SM109 彩虹圈": "Rainbow Spring Coil Toy (SM109)",
    "355-1 灯光YOYO球": "LED Light-Up Yo-Yo Ball (355-1)",
    # JIAOSHI
    "超轻粘土 12色 (Light Clay 12's)": "Super Light Air-Dry Clay 12 Colors",
    "超轻粘土 24色 (Light Clay 24's)": "Super Light Air-Dry Clay 24 Colors",
    "超轻粘土 36色 (Light Clay 36's)": "Super Light Air-Dry Clay 36 Colors",
}

COLOR_MAP = {
    "马卡绿": "Macaron Green",
    "马卡黄": "Macaron Yellow",
    "马卡紫": "Macaron Purple",
    "紫色": "Purple",
    "桃红": "Peach Pink",
    "玫红": "Rose Red",
    "艳黄": "Bright Yellow",
    "宝蓝": "Royal Blue",
    "艳红": "Bright Red",
    "橙色": "Orange",
    "黑色": "Black",
    "圣诞绿": "Christmas Green",
    "本色": "Natural Kraft",
    "金属金": "Metallic Gold",
}


def translate_name(name_zh: str, model_code: str = "") -> str:
    if name_zh in EXACT_EN:
        return EXACT_EN[name_zh]
    # Pattern 1: 积木 <model>
    if name_zh.startswith("积木 "):
        return f"Building Blocks Set ({name_zh[3:].strip()})"
    # Pattern 2: 笔袋 <model>
    if name_zh.startswith("笔袋 "):
        return f"Pencil Bag / Pouch ({name_zh[3:].strip()})"
    # Pattern 3: 铁盒/文具盒 <model>
    if name_zh.startswith("铁盒/文具盒 "):
        return f"Metal Tin Pencil Case / Box ({name_zh[7:].strip()})"
    # Pattern 4: 手提袋 (Jinhua Colorful Packaging)
    if name_zh.startswith("手提袋 "):
        rest = name_zh[4:]
        if "花色系列" in rest:
            m = re.search(r"(HB\d+)\s+(\S+)\s+\((\d+pcs)/包\)", rest)
            if m:
                return f"Printed Paper Gift Bag {m.group(1)} ({m.group(2)}, {m.group(3)}/Pack)"
        if "混色A" in rest:
            return "Paper Gift Bag Assorted Pastels A (16x22x8cm, 6pcs/Pack)"
        if "混色B" in rest:
            return "Paper Gift Bag Assorted Classic B (16x22x8cm, 6pcs/Pack)"
        m = re.match(r"(\S+)\s+(\S+)\s+\((\d+pcs)/包\)", rest)
        if m:
            col_en = COLOR_MAP.get(m.group(1), m.group(1))
            return f"Paper Gift Bag - {col_en} ({m.group(2)}, {m.group(3)}/Pack)"
    return name_zh


def build_excel(items: list[dict], audit: list[dict], out_path: Path):
    wb = openpyxl.Workbook()

    # ---------- Sheet 1: Summary ----------
    ws_sum = wb.active
    ws_sum.title = "Summary 汇总"
    thin = Side(style="thin", color="D1D5DB")
    border = Border(left=thin, right=thin, top=thin, bottom=thin)
    hdr_fill = PatternFill("solid", fgColor="1E3A5F")
    hdr_font = Font(name="Calibri", size=11, bold=True, color="FFFFFF")
    sub_fill = PatternFill("solid", fgColor="EEF2F7")
    bold_font = Font(name="Calibri", size=11, bold=True)
    reg_font = Font(name="Calibri", size=10)

    ws_sum.merge_cells("A1:G1")
    ws_sum["A1"] = "CHINA PO MASTER SUMMARY — CONTAINER MBS26-A-9M (ALL 22 PO GROUPS / 41 FILES)"
    ws_sum["A1"].font = Font(name="Calibri", size=14, bold=True, color="1E3A5F")
    ws_sum["A1"].alignment = Alignment(horizontal="left", vertical="center")
    ws_sum.row_dimensions[1].height = 28

    sum_headers = ["#", "PO Group / Supplier 供应商", "SKUs 款数", "PO Cartons 总件数", "Total Qty 总数量", "Total Amount (RMB)", "Factory Photos 原厂图"]
    ws_sum.append(sum_headers)
    for c in range(1, 8):
        cell = ws_sum.cell(2, c)
        cell.fill = hdr_fill
        cell.font = hdr_font
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = border
    ws_sum.row_dimensions[2].height = 24

    for idx, a in enumerate(audit, 1):
        r = idx + 2
        vals = [idx, a["group"], a["skus"], a["ctns"], a["totalQty"], a["amountRmb"], a["photos"]]
        for c, v in enumerate(vals, 1):
            cell = ws_sum.cell(r, c, v)
            cell.font = reg_font
            cell.border = border
            cell.alignment = Alignment(horizontal="left" if c == 2 else "right" if c >= 3 else "center", vertical="center")
            if c == 6:
                cell.number_format = "#,##0.00"
            elif c in (4, 5):
                cell.number_format = "#,##0.##"
        ws_sum.row_dimensions[r].height = 20

    tot_r = len(audit) + 3
    ws_sum.cell(tot_r, 1, "").border = border
    ws_sum.cell(tot_r, 2, "GRAND TOTAL 总计").font = bold_font
    ws_sum.cell(tot_r, 3, f"=SUM(C3:C{tot_r-1})")
    ws_sum.cell(tot_r, 4, f"=SUM(D3:D{tot_r-1})")
    ws_sum.cell(tot_r, 5, f"=SUM(E3:E{tot_r-1})")
    ws_sum.cell(tot_r, 6, f"=SUM(F3:F{tot_r-1})")
    ws_sum.cell(tot_r, 7, f"=SUM(G3:G{tot_r-1})")
    for c in range(1, 8):
        cell = ws_sum.cell(tot_r, c)
        cell.fill = sub_fill
        cell.font = bold_font
        cell.border = border
        if c == 6:
            cell.number_format = "#,##0.00"
        elif c in (3, 4, 5, 7):
            cell.number_format = "#,##0.##"
    ws_sum.row_dimensions[tot_r].height = 24

    for col_i, w in enumerate([5, 44, 12, 16, 16, 18, 16], 1):
        ws_sum.column_dimensions[get_column_letter(col_i)].width = w
    ws_sum.page_setup.orientation = ws_sum.ORIENTATION_LANDSCAPE
    ws_sum.page_setup.paperSize = ws_sum.PAPERSIZE_A4
    ws_sum.sheet_properties.pageSetUpPr.fitToPage = True
    ws_sum.page_setup.fitToWidth = 1
    ws_sum.page_setup.fitToHeight = 0

    # ---------- Sheet 2: PO_Master (Bilingual + Thumbnails + 21 Branches) ----------
    ws = wb.create_sheet("PO_Master 中英总表")
    base_headers = [
        "ID",
        "Photo\n图片",
        "PO No\n单号",
        "Vendor\n供应商",
        "Model Code\n货号/型号",
        "Product Name (ZH)\n中文品名",
        "Product Name (EN)\n英文翻译",
        "Barcode / ISBN\n条码",
        "Qty/Ctn\n每箱装量",
        "PO Ctn\nPO件数",
        "PO Total\nPO总数",
        "Cost (RMB)\n单价",
        "Amount (RMB)\n总金额",
        "Checked Ctn\n实查件数",
        "Notes\n备注",
    ]
    all_headers = base_headers + DEFAULT_BRANCHES
    ws.append(all_headers)
    ws.row_dimensions[1].height = 30
    branch_fill = PatternFill("solid", fgColor="0F766E")
    for c in range(1, len(all_headers) + 1):
        cell = ws.cell(1, c)
        cell.fill = branch_fill if c > len(base_headers) else hdr_fill
        cell.font = Font(name="Calibri", size=10, bold=True, color="FFFFFF")
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = border

    zebra = PatternFill("solid", fgColor="F8FAFC")
    warn_fill = PatternFill("solid", fgColor="FEF3C7")

    for idx, it in enumerate(items, 2):
        row_vals = [
            it["id"],
            "",
            it["poNo"],
            it["vendor"],
            it["modelCode"],
            it["nameZh"],
            it["nameEn"],
            it["barcode"],
            it["qtyPerCtn"],
            it["poCtn"],
            it["poTotalQty"],
            it["costRmb"],
            it["poAmountRmb"],
            "",
            it["notes"],
        ] + [""] * len(DEFAULT_BRANCHES)

        is_warn = "⚠️" in it["notes"]
        for c, v in enumerate(row_vals, 1):
            cell = ws.cell(idx, c, v)
            cell.font = Font(name="Calibri", size=9.5, bold=(c in (1, 5)))
            cell.border = border
            if is_warn:
                cell.fill = warn_fill
            elif idx % 2 == 1:
                cell.fill = zebra
            if c in (9, 10, 11):
                cell.alignment = Alignment(horizontal="right", vertical="center")
                cell.number_format = "#,##0.##"
            elif c in (12, 13):
                cell.alignment = Alignment(horizontal="right", vertical="center")
                cell.number_format = "#,##0.00"
            elif c in (1, 2, 8, 14) or c > len(base_headers):
                cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
            else:
                cell.alignment = Alignment(horizontal="left", vertical="center", wrap_text=True)

        # Embed small thumbnail if photo exists
        if it["poPhoto"]:
            img_path = APP_DIR / it["poPhoto"]
            if img_path.exists():
                ws.row_dimensions[idx].height = 48
                xl_img = XLImage(str(img_path))
                # Fit within 56x56 px cleanly
                scale = min(56 / xl_img.width, 56 / xl_img.height, 1.0)
                xl_img.width = int(xl_img.width * scale)
                xl_img.height = int(xl_img.height * scale)
                ws.add_image(xl_img, f"B{idx}")
            else:
                ws.row_dimensions[idx].height = 24
        else:
            ws.row_dimensions[idx].height = 24

    # Column widths
    widths = [8, 10, 16, 22, 15, 28, 34, 16, 10, 9, 10, 10, 12, 11, 24] + [11] * len(DEFAULT_BRANCHES)
    for c, w in enumerate(widths, 1):
        ws.column_dimensions[get_column_letter(c)].width = w

    ws.freeze_panes = "F2"
    ws.auto_filter.ref = f"A1:{get_column_letter(len(all_headers))}{len(items)+1}"
    ws.print_title_rows = "1:1"
    ws.page_setup.orientation = ws.ORIENTATION_LANDSCAPE
    ws.page_setup.paperSize = ws.PAPERSIZE_A4
    ws.sheet_properties.pageSetUpPr.fitToPage = True
    ws.page_setup.fitToWidth = 1
    ws.page_setup.fitToHeight = 0

    wb.save(out_path)


def build_printable_html(items: list[dict], audit: list[dict], out_path: Path):
    """Build standalone gorgeous A4 bilingual printable HTML PO catalog."""
    # Group items by vendor + poNo preserving exact order
    groups = []
    seen = {}
    for it in items:
        key = f"{it['vendor']} — PO {it['poNo']}"
        if key not in seen:
            seen[key] = []
            groups.append((key, it["vendor"], it["poNo"], seen[key]))
        seen[key].append(it)

    tot_skus = len(items)
    tot_ctns = round(sum(x["poCtn"] for x in items), 2)
    tot_qty = int(round(sum(x["poTotalQty"] for x in items)))
    tot_amt = sum(x["poAmountRmb"] for x in items)

    vendor_opts = "\n".join(
        f'<option value="{html_lib.escape(key)}">{html_lib.escape(key)} ({len(lst)} SKUs)</option>'
        for key, _, _, lst in groups
    )

    sections_html = []
    for g_idx, (key, vendor, po_no, lst) in enumerate(groups, 1):
        g_ctns = round(sum(x["poCtn"] for x in lst), 2)
        g_qty = int(round(sum(x["poTotalQty"] for x in lst)))
        g_amt = sum(x["poAmountRmb"] for x in lst)

        rows_html = []
        for idx, it in enumerate(lst, 1):
            img_tag = (
                f'<img src="../{html_lib.escape(it["poPhoto"])}" alt="" loading="lazy">'
                if it["poPhoto"]
                else '<div class="no-img">—</div>'
            )
            bc_html = f'<div class="bc">{html_lib.escape(it["barcode"])}</div>' if it["barcode"] else ""
            note_html = f'<div class="note">{html_lib.escape(it["notes"])}</div>' if it["notes"] else ""
            warn_cls = " warn-row" if "⚠️" in it["notes"] else ""
            rows_html.append(
                f'<tr class="item-row{warn_cls}" data-search="{html_lib.escape((it["modelCode"]+" "+it["nameZh"]+" "+it["nameEn"]+" "+it["vendor"]+" "+it["poNo"]+" "+it["barcode"]).lower())}">'
                f'<td class="c">{idx}</td>'
                f'<td class="c img-cell">{img_tag}</td>'
                f'<td class="code">{html_lib.escape(it["modelCode"])}{bc_html}</td>'
                f'<td class="name"><div class="en">{html_lib.escape(it["nameEn"])}</div><div class="zh">{html_lib.escape(it["nameZh"])}</div>{note_html}</td>'
                f'<td class="r">{it["qtyPerCtn"]:g}</td>'
                f'<td class="r b">{it["poCtn"]:g}</td>'
                f'<td class="r">{it["poTotalQty"]:,.0f}</td>'
                f'<td class="r price-col">¥{it["costRmb"]:.2f}</td>'
                f'<td class="r price-col">¥{it["poAmountRmb"]:,.2f}</td>'
                f'<td class="check-col"></td>'
                f'<td class="check-col"></td>'
                f"</tr>"
            )

        sections_html.append(
            f'<section class="po-section" data-group="{html_lib.escape(key)}">'
            f'<div class="po-header">'
            f'<div><span class="po-num">#{g_idx}</span> <strong>{html_lib.escape(vendor)}</strong> <span class="po-badge">PO: {html_lib.escape(po_no)}</span></div>'
            f'<div class="po-meta">{len(lst)} SKUs &nbsp;|&nbsp; <strong>{g_ctns:g} CTNs</strong> &nbsp;|&nbsp; {g_qty:,} pcs <span class="price-col">&nbsp;|&nbsp; ¥{g_amt:,.2f}</span></div>'
            f"</div>"
            f"<table><thead><tr>"
            f'<th style="width:28px">#</th>'
            f'<th style="width:58px">Photo<br>图片</th>'
            f'<th style="width:105px">Model / Barcode<br>货号 / 条码</th>'
            f'<th>Product Description (EN / ZH)<br>中英文品名</th>'
            f'<th style="width:52px">Qty/Ctn<br>每箱</th>'
            f'<th style="width:48px">PO Ctn<br>件数</th>'
            f'<th style="width:62px">Total Qty<br>总数量</th>'
            f'<th class="price-col" style="width:62px">Cost RMB<br>单价</th>'
            f'<th class="price-col" style="width:74px">Amt RMB<br>金额</th>'
            f'<th class="check-col" style="width:58px">Actual Ctn<br>实查件数</th>'
            f'<th class="check-col" style="width:110px">Barcode / Remarks<br>实测条码 / 备注</th>'
            f"</tr></thead><tbody>"
            + "\n".join(rows_html)
            + "</tbody></table></section>"
        )

    doc_html = f"""<!DOCTYPE html>
<html lang="zh-Hans">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>China PO Bilingual Printable Sheet — Container MBS26-A-9M</title>
<style>
  :root {{
    --ink: #0f172a;
    --muted: #475569;
    --line: #cbd5e1;
    --navy: #1e3a5f;
    --teal: #0f766e;
    --bg: #f1f5f9;
  }}
  * {{ box-sizing: border-box; }}
  body {{
    margin: 0;
    font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
    color: var(--ink);
    background: var(--bg);
    font-size: 12px;
    line-height: 1.35;
  }}
  .toolbar {{
    position: sticky;
    top: 0;
    z-index: 20;
    background: var(--navy);
    color: #fff;
    padding: 10px 16px;
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    align-items: center;
    box-shadow: 0 2px 10px rgba(0,0,0,.18);
  }}
  .toolbar h1 {{ margin: 0; font-size: 15px; font-weight: 700; margin-right: auto; }}
  .toolbar select, .toolbar input[type="search"] {{
    padding: 6px 10px; border-radius: 6px; border: 1px solid rgba(255,255,255,.25);
    background: rgba(255,255,255,.12); color: #fff; font-size: 12px;
  }}
  .toolbar select option {{ color: #0f172a; background: #fff; }}
  .toolbar input::placeholder {{ color: rgba(255,255,255,.7); }}
  .toolbar label {{ display: inline-flex; align-items: center; gap: 5px; font-size: 12px; cursor: pointer; user-select: none; }}
  .btn-print {{
    background: #10b981; color: #fff; border: none; padding: 7px 14px;
    border-radius: 6px; font-weight: 700; cursor: pointer; font-size: 13px;
  }}
  .btn-print:hover {{ background: #059669; }}

  .sheet {{
    max-width: 1120px;
    margin: 16px auto;
    background: #fff;
    padding: 18px 22px;
    border-radius: 8px;
    box-shadow: 0 1px 4px rgba(0,0,0,.08);
  }}
  .doc-banner {{
    display: flex; justify-content: space-between; align-items: flex-end;
    border-bottom: 2px solid var(--navy); padding-bottom: 10px; margin-bottom: 14px;
  }}
  .doc-banner h2 {{ margin: 0 0 4px 0; font-size: 18px; color: var(--navy); }}
  .doc-banner .sub {{ color: var(--muted); font-size: 12px; }}
  .kpi-row {{ display: flex; gap: 14px; font-size: 12px; }}
  .kpi {{ background: #f8fafc; border: 1px solid var(--line); padding: 6px 10px; border-radius: 6px; text-align: right; }}
  .kpi .v {{ font-size: 15px; font-weight: 800; color: var(--navy); }}

  .po-section {{ margin-bottom: 18px; }}
  .page-break-vendors .po-section {{ break-before: page; page-break-before: always; }}
  .page-break-vendors .po-section:first-of-type {{ break-before: auto; page-break-before: auto; }}

  .po-header {{
    display: flex; justify-content: space-between; align-items: center;
    background: #eef2f7; border: 1px solid var(--line); border-bottom: none;
    padding: 6px 10px; font-size: 12.5px;
  }}
  .po-num {{
    display: inline-block; background: var(--navy); color: #fff;
    font-weight: 700; padding: 1px 6px; border-radius: 4px; margin-right: 4px; font-size: 11px;
  }}
  .po-badge {{
    display: inline-block; background: #fff; border: 1px solid #94a3b8;
    padding: 1px 6px; border-radius: 4px; font-family: monospace; font-size: 11px; margin-left: 6px;
  }}
  .po-meta {{ color: var(--muted); font-size: 11.5px; }}

  table {{ width: 100%; border-collapse: collapse; table-layout: fixed; }}
  th, td {{ border: 1px solid var(--line); padding: 4px 6px; vertical-align: middle; word-wrap: break-word; }}
  thead th {{ background: var(--navy); color: #fff; font-weight: 600; font-size: 10.5px; text-align: center; }}
  tbody tr:nth-child(even) {{ background: #f8fafc; }}
  tr.warn-row {{ background: #fef3c7 !important; }}
  tr {{ break-inside: avoid; page-break-inside: avoid; }}

  .c {{ text-align: center; }}
  .r {{ text-align: right; font-variant-numeric: tabular-nums; }}
  .b {{ font-weight: 700; }}
  .code {{ font-family: Consolas, monospace; font-weight: 700; font-size: 11px; color: #0f172a; }}
  .bc {{ font-size: 9.5px; color: var(--teal); font-weight: 600; margin-top: 2px; }}
  .name .en {{ font-weight: 600; color: #0f172a; font-size: 11.5px; }}
  .name .zh {{ color: #334155; font-size: 11px; margin-top: 1px; }}
  .note {{ font-size: 10px; color: #b45309; margin-top: 2px; }}

  .img-cell {{ padding: 2px; }}
  .img-cell img {{ max-width: 52px; max-height: 52px; display: block; margin: auto; object-fit: contain; border-radius: 3px; }}
  .no-img {{ color: #cbd5e1; font-size: 11px; }}

  body.hide-price .price-col {{ display: none !important; }}
  body.hide-check .check-col {{ display: none !important; }}

  @page {{ size: A4 landscape; margin: 8mm; }}
  @media print {{
    body {{ background: #fff; font-size: 10.5px; }}
    .toolbar {{ display: none !important; }}
    .sheet {{ margin: 0; padding: 0; max-width: none; box-shadow: none; border-radius: 0; }}
    thead {{ display: table-header-group; }}
    .po-header {{ break-after: avoid; page-break-after: avoid; }}
    * {{ -webkit-print-color-adjust: exact; print-color-adjust: exact; }}
  }}
</style>
</head>
<body>
  <div class="toolbar">
    <h1>🖨️ China PO Bilingual Printable Catalog — MBS26-A-9M</h1>
    <input type="search" id="q" placeholder="Search model / name / vendor..." oninput="applyFilter()">
    <select id="vendorFilter" onchange="applyFilter()">
      <option value="">All 22 PO Groups ({tot_skus} SKUs)</option>
      {vendor_opts}
    </select>
    <label><input type="checkbox" id="chkPrice" checked onchange="document.body.classList.toggle('hide-price', !this.checked)"> Show RMB Price</label>
    <label><input type="checkbox" id="chkCheck" checked onchange="document.body.classList.toggle('hide-check', !this.checked)"> Warehouse Check Cols</label>
    <label><input type="checkbox" id="chkBreak" onchange="document.body.classList.toggle('page-break-vendors', this.checked)"> Page Break / Vendor</label>
    <button class="btn-print" onclick="window.print()">🖨️ Print / Save PDF</button>
  </div>

  <div class="sheet">
    <div class="doc-banner">
      <div>
        <h2>CHINA PO MASTER CHECKLIST (BILINGUAL EN/ZH) — CONTAINER MBS26-A-9M</h2>
        <div class="sub">Complete Verified Consolidation of All 22 PO Groups (41 Source Files) &nbsp;·&nbsp; MBS World / LBS</div>
      </div>
      <div class="kpi-row">
        <div class="kpi"><div>Total SKUs</div><div class="v">{tot_skus}</div></div>
        <div class="kpi"><div>Total Cartons</div><div class="v">{tot_ctns:g}</div></div>
        <div class="kpi"><div>Total Units</div><div class="v">{tot_qty:,}</div></div>
        <div class="kpi price-col"><div>Total RMB</div><div class="v">¥{tot_amt:,.2f}</div></div>
      </div>
    </div>

    {''.join(sections_html)}
  </div>

<script>
function applyFilter() {{
  const q = document.getElementById('q').value.trim().toLowerCase();
  const vf = document.getElementById('vendorFilter').value;
  document.querySelectorAll('.po-section').forEach(sec => {{
    const matchGroup = !vf || sec.dataset.group === vf;
    let visibleRows = 0;
    sec.querySelectorAll('.item-row').forEach(tr => {{
      const ok = matchGroup && (!q || tr.dataset.search.includes(q));
      tr.style.display = ok ? '' : 'none';
      if (ok) visibleRows++;
    }});
    sec.style.display = visibleRows > 0 ? '' : 'none';
  }});
}}
</script>
</body>
</html>"""
    out_path.write_text(doc_html, encoding="utf-8")


def main():
    raw_path = EXPORT_DIR / "MBS26-A-9M_PO_Raw.json"
    data = json.loads(raw_path.read_text(encoding="utf-8"))
    items = data["items"]
    audit = data["audit"]

    cjk_re = re.compile(r"[\u4e00-\u9fff]")
    leftover = []
    for it in items:
        en = translate_name(it["nameZh"], it["modelCode"])
        it["nameEn"] = en
        if cjk_re.search(en):
            leftover.append((it["id"], it["nameZh"], en))

    if leftover:
        print(f"WARNING: {len(leftover)} items still contain CJK in nameEn:")
        for x in leftover[:20]:
            print(" ", x)
    else:
        print(f"OK: All {len(items)} SKUs translated cleanly to English (0 CJK remaining)!")

    # 1. Final JSON
    final_json = EXPORT_DIR / "MBS26-A-9M_PO_Data.json"
    final_json.write_text(
        json.dumps({"container": "MBS26-A-9M", "branches": DEFAULT_BRANCHES, "audit": audit, "items": items}, ensure_ascii=False, indent=2),
        encoding="utf-8",
    )

    # 2. JS bundle for PWA (compact)
    compact_items = {}
    for it in items:
        compact_items[it["id"]] = {
            "id": it["id"],
            "poNo": it["poNo"],
            "vendor": it["vendor"],
            "modelCode": it["modelCode"],
            "nameZh": it["nameZh"],
            "nameEn": it["nameEn"],
            "barcode": it["barcode"],
            "costRmb": it["costRmb"],
            "qtyPerCtn": it["qtyPerCtn"],
            "poCtn": it["poCtn"],
            "poTotalQty": it["poTotalQty"],
            "poPhoto": it["poPhoto"],
            "notes": it["notes"],
        }
    js_payload = {
        "containerId": "MBS26-A-9M",
        "containerName": "MBS26-A-9M (22 PO Groups · 479 SKUs)",
        "branches": DEFAULT_BRANCHES,
        "items": compact_items,
    }
    js_path = JS_DIR / "default-data.js"
    js_path.write_text(
        "// Auto-generated from all 41 PO source files in D:\\CHINA PO SOFTCOPY LBS\n"
        "window.DEFAULT_PO_SEED = " + json.dumps(js_payload, ensure_ascii=False, separators=(",", ":")) + ";\n",
        encoding="utf-8",
    )

    # 3. Bilingual Excel with embedded thumbnails + 21 branches
    xlsx_path = EXPORT_DIR / "MBS26-A-9M_PO_Master_Bilingual.xlsx"
    build_excel(items, audit, xlsx_path)

    # 4. Standalone A4 printable bilingual HTML
    html_path = EXPORT_DIR / "MBS26-A-9M_PO_Printable_A4.html"
    build_printable_html(items, audit, html_path)

    print(f"Generated:\n  - {final_json}\n  - {js_path} ({js_path.stat().st_size/1024:.1f} KB)\n  - {xlsx_path} ({xlsx_path.stat().st_size/1024/1024:.2f} MB)\n  - {html_path} ({html_path.stat().st_size/1024:.1f} KB)")


if __name__ == "__main__":
    main()
