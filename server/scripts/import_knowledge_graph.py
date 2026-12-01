# -*- coding: utf-8 -*-
"""
研究链路知识图谱数据库导入
- 源数据: research_chain_graph.json (20160 nodes, 56031 edges)
- 目标: knowledge_entries / knowledge_graph_nodes / knowledge_graph_edges
"""

import sqlite3
import json
import os
import uuid
from datetime import datetime

DB_PATH = r"D:\TRAE\mat-extract\server\data\mat-extract.db"
GRAPH_JSON = r"W:\数据\文献\低密度钢_交付文件\output\research_chain_full\research_chain_graph.json"

BATCH_SIZE = 500

def main():
    print(f"=== 研究链路知识图谱数据库导入 ===")
    print(f"时间: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")

    # 1. 读取图谱 JSON
    print(f"\n1. 读取图谱数据: {GRAPH_JSON}")
    with open(GRAPH_JSON, 'r', encoding='utf-8') as f:
        graph = json.load(f)

    nodes = graph.get('nodes', [])
    edges = graph.get('edges', [])
    print(f"   节点: {len(nodes)}, 边: {len(edges)}")

    conn = sqlite3.connect(DB_PATH)
    cur = conn.cursor()

    # 2. 清空旧数据
    print("\n2. 清空旧知识图谱数据...")
    cur.execute("DELETE FROM knowledge_graph_edges")
    cur.execute("DELETE FROM knowledge_graph_nodes")
    cur.execute("DELETE FROM knowledge_entries WHERE entry_type LIKE 'research_chain%'")
    conn.commit()
    print("   已清空")

    # 3. 创建 knowledge_entries 并导入 nodes
    print(f"\n3. 导入节点 (批量 {BATCH_SIZE})...")

    # 为每种节点类型创建一个 knowledge_entry
    entry_map = {}  # entry_type -> entry_id
    node_types = set()
    for n in nodes:
        node_types.add(n.get('type', 'unknown'))

    now_str = datetime.now().strftime('%Y-%m-%dT%H:%M:%S')
    for nt in node_types:
        entry_id = str(uuid.uuid4())
        entry_type = f'research_chain_{nt.lower()}'
        cur.execute("""
            INSERT INTO knowledge_entries (id, entry_type, title, content, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
        """, (entry_id, entry_type, f'研究链路-{nt}节点集', f'共{sum(1 for n in nodes if n.get("type")==nt)}个{nt}类型节点', now_str, now_str))
        entry_map[nt] = entry_id
    conn.commit()
    print(f"   创建 {len(entry_map)} 个 knowledge_entries")

    # 导入节点
    node_id_map = {}  # original_id -> db_id
    node_values = []
    for idx, node in enumerate(nodes):
        db_id = str(uuid.uuid4())
        node_id_map[node['id']] = db_id
        entry_id = entry_map.get(node.get('type', 'unknown'), entry_map.get('unknown', ''))
        entity_name = node.get('label', node.get('id', ''))[:500]
        properties = json.dumps({
            'original_id': node['id'],
            'type': node.get('type', ''),
            'label': node.get('label', ''),
            'category': node.get('category'),
            'role': node.get('role'),
            'properties': node.get('properties', {}),
            'source_records': node.get('source_records', [])
        }, ensure_ascii=False)
        node_values.append((db_id, entry_id, node.get('type', 'unknown'), entity_name, '', properties, now_str))

        if len(node_values) >= BATCH_SIZE:
            cur.executemany("""
                INSERT INTO knowledge_graph_nodes (id, knowledge_entry_id, entity_type, entity_name, entity_value, properties_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            """, node_values)
            conn.commit()
            print(f"   已导入 {idx+1}/{len(nodes)} 节点")
            node_values = []

    if node_values:
        cur.executemany("""
            INSERT INTO knowledge_graph_nodes (id, knowledge_entry_id, entity_type, entity_name, entity_value, properties_json, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, node_values)
        conn.commit()
        print(f"   已导入 {len(nodes)}/{len(nodes)} 节点")

    # 4. 导入边
    print(f"\n4. 导入边 (批量 {BATCH_SIZE})...")
    edge_values = []
    for idx, edge in enumerate(edges):
        edge_id = str(uuid.uuid4())
        source_db_id = node_id_map.get(edge.get('source', ''))
        target_db_id = node_id_map.get(edge.get('target', ''))
        if not source_db_id or not target_db_id:
            continue
        rel_type = edge.get('type', 'unknown')
        properties = json.dumps({
            'weight': edge.get('weight', 1),
            'source_records': edge.get('source_records', [])
        }, ensure_ascii=False)
        # knowledge_entry_id: use source node's entry
        source_entry = entry_map.get('', '')
        edge_values.append((edge_id, source_entry, source_db_id, target_db_id, rel_type, properties, now_str))

        if len(edge_values) >= BATCH_SIZE:
            cur.executemany("""
                INSERT INTO knowledge_graph_edges (id, knowledge_entry_id, source_node_id, target_node_id, relation_type, properties_json, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            """, edge_values)
            conn.commit()
            print(f"   已导入 {idx+1}/{len(edges)} 边")
            edge_values = []

    if edge_values:
        cur.executemany("""
            INSERT INTO knowledge_graph_edges (id, knowledge_entry_id, source_node_id, target_node_id, relation_type, properties_json, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
        """, edge_values)
        conn.commit()
        print(f"   已导入 {len(edges)}/{len(edges)} 边")

    # 5. 验证
    print("\n5. 验证导入结果...")
    cur.execute("SELECT COUNT(*) FROM knowledge_graph_nodes")
    node_count = cur.fetchone()[0]
    cur.execute("SELECT COUNT(*) FROM knowledge_graph_edges")
    edge_count = cur.fetchone()[0]
    cur.execute("SELECT COUNT(*) FROM knowledge_entries WHERE entry_type LIKE 'research_chain%'")
    entry_count = cur.fetchone()[0]

    print(f"   knowledge_entries: {entry_count}")
    print(f"   knowledge_graph_nodes: {node_count}")
    print(f"   knowledge_graph_edges: {edge_count}")

    # 节点类型分布
    cur.execute("SELECT entity_type, COUNT(*) FROM knowledge_graph_nodes GROUP BY entity_type ORDER BY COUNT(*) DESC")
    print("\n   节点类型分布:")
    for r in cur.fetchall():
        print(f"     {r[0]}: {r[1]}")

    # 边类型分布
    cur.execute("SELECT relation_type, COUNT(*) FROM knowledge_graph_edges GROUP BY relation_type ORDER BY COUNT(*) DESC")
    print("\n   边类型分布:")
    for r in cur.fetchall():
        print(f"     {r[0]}: {r[1]}")

    conn.close()
    print(f"\n=== 导入完成 ===")
    print(f"时间: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")

if __name__ == '__main__':
    main()
