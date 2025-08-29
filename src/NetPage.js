import React, { useState, useEffect, useRef } from 'react';
import mqtt from 'mqtt';
import {
  Layout, Card, Form, Input, Button, Table, Tag, Badge,
  Typography, Space, Divider, List, Statistic, Row, Col,
  Collapse, Spin, Alert, Select, Modal, Tooltip
} from 'antd';
import { message } from 'antd';
import {
  WifiOutlined, LinkOutlined,
  DisconnectOutlined, SendOutlined, DatabaseOutlined,
  SettingOutlined, ArrowUpOutlined, ArrowDownOutlined,
  SyncOutlined, PlusOutlined
} from '@ant-design/icons';

const { Header, Content, Footer } = Layout;
const { Title, Text, Paragraph } = Typography;
const { Panel } = Collapse;
const { Option } = Select;
const { Item: FormItem } = Form;

const MQTTClientAntd = () => {
  // 状态管理
  const [connectionStatus, setConnectionStatus] = useState('disconnected');
  const [messageContent, setMessageContent] = useState('');
  const [receivedMessages, setReceivedMessages] = useState([]);
  const [currentData, setCurrentData] = useState(null);
  const [receiveTopic, setReceiveTopic] = useState(''); // 接收主题
  const [sendTopic, setSendTopic] = useState(''); // 发送主题
  const [selectedMac, setSelectedMac] = useState('');
  const [macList, setMacList] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadingMac, setLoadingMac] = useState(false);
  const [form] = Form.useForm();
  const [addMacModalVisible, setAddMacModalVisible] = useState(false);
  const [addMacForm] = Form.useForm();
  const [addingMac, setAddingMac] = useState(false);

  // MQTT客户端实例引用
  const clientRef = useRef(null);

  // 初始表单值（隐藏后仍需保留默认值用于连接）
  const initialClientOptions = {
    host: 'sensor.bodyta.com',
    port: 8083,
    path: '/mqtt',
    clientId: `react-mqtt-client-${Math.random().toString(16).substr(2, 8)}`,
    username: '',
    password: ''
  };

  // 获取MAC地址列表 - 包含satoken认证
  const fetchMacList = async () => {
    try {
      setLoadingMac(true);
      const satoken = localStorage.getItem('satoken');
      if (!satoken) {
        message.warning('未找到认证信息，请先登录');
        setLoadingMac(false);
        return;
      }

      const response = await fetch('http://slave1.jq-industries.com:9091/api/tools/nettools', {
        method: 'GET',
        headers: {
          'satoken': `${satoken}`,
          'Content-Type': 'application/json'
        }
      });

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }

      const data = await response.json();
      if (data.code === 0 && Array.isArray(data.data)) {
        setMacList(data.data);
        if (data.data.length > 0 && !selectedMac) {
          handleMacChange(data.data[0].mac); // 自动选择第一个并转大写
        }
        message.success('MAC地址列表加载成功');
      } else {
        message.error(`获取MAC地址列表失败: ${data.msg || '数据格式不正确'}`);
        console.error('MAC地址列表数据格式错误', data);
      }
    } catch (error) {
      message.error(`获取MAC地址列表失败: ${error.message}`);
      console.error('获取MAC地址列表时出错', error);
    } finally {
      setLoadingMac(false);
    }
  };

  // 添加新的MAC地址
  const addMacAddress = async () => {
    try {
      const values = await addMacForm.validateFields();
      setAddingMac(true);
      const satoken = localStorage.getItem('satoken');
      if (!satoken) {
        message.warning('未找到认证信息，请先登录');
        setAddingMac(false);
        return;
      }

      const response = await fetch('http://slave1.jq-industries.com:9091/api/tools/addNettools', {
        method: 'POST',
        headers: {
          'satoken': `${satoken}`,
          'Content-Type': 'application/json',
          'accept': '*/*'
        },
        body: JSON.stringify({
          id: 0,
          mac: values.mac.trim(),
          name: values.name.trim()
        })
      });

      if (!response.ok) {
        throw new Error(`添加失败，HTTP状态码: ${response.status}`);
      }

      const data = await response.json();
      if (data.code === 0) {
        message.success('MAC地址添加成功');
        setAddMacModalVisible(false);
        addMacForm.resetFields();
        fetchMacList();
      } else {
        message.error(`添加失败: ${data.msg || '未知错误'}`);
        console.error('添加MAC地址失败', data);
      }
    } catch (error) {
      message.error(`添加MAC地址时出错: ${error.message}`);
      console.error('添加MAC地址错误', error);
    } finally {
      setAddingMac(false);
    }
  };

  // 处理MAC地址选择变化（自动转大写）
  const handleMacChange = (mac) => {
    const upperMac = mac.toUpperCase(); // MAC地址统一转大写
    setSelectedMac(upperMac);
    const newReceiveTopic = `/wifi/${upperMac}`;
    setReceiveTopic(newReceiveTopic);
    
    // 未设置发送主题时，默认与接收主题一致
    if (!sendTopic) {
      setSendTopic(newReceiveTopic);
    }

    // 已连接时自动切换订阅主题
    if (clientRef.current && connectionStatus === 'connected' && receiveTopic) {
      clientRef.current.unsubscribe(receiveTopic, (err) => {
        if (err) {
          console.error('取消订阅旧主题失败', err);
        }
        clientRef.current.subscribe(newReceiveTopic, (err) => {
          if (!err) {
            message.info(`已切换订阅主题: ${newReceiveTopic}`);
          } else {
            message.error('切换订阅主题失败');
            console.error('订阅新主题失败', err);
          }
        });
      });
    }
  };

  // 组件挂载时加载MAC列表
  useEffect(() => {
    fetchMacList();
  }, []);

  // 连接MQTT服务器（使用默认配置）
  const connect = async () => {
    try {
      setLoading(true);
      if (clientRef.current) {
        clientRef.current.end();
      }

      // 使用默认连接配置
      const clientOptions = initialClientOptions;
      const url = `ws://${clientOptions.host}:${clientOptions.port}${clientOptions.path}`;
      const options = {
        clientId: clientOptions.clientId,
        clean: true,
        connectTimeout: 4000,
        username: clientOptions.username,
        password: clientOptions.password,
        reconnectPeriod: 1000,
      };

      clientRef.current = mqtt.connect(url, options);

      // 连接成功回调
      clientRef.current.on('connect', () => {
        setConnectionStatus('connected');
        setLoading(false);
        message.success('Connected to MQTT broker successfully');

        // 订阅主题逻辑
        if (receiveTopic) {
          clientRef.current.subscribe(receiveTopic, (err) => {
            if (!err) {
              message.info(`Subscribed to receive topic: ${receiveTopic}`);
            } else {
              message.error('Failed to subscribe to receive topic');
            }
          });
        } else if (macList.length > 0) {
          // 无主题但有MAC列表时，自动订阅第一个（转大写）
          const upperMac = macList[0].mac.toUpperCase();
          const defaultReceiveTopic = `/wifi/${upperMac}`;
          setSelectedMac(upperMac);
          setReceiveTopic(defaultReceiveTopic);
          setSendTopic(defaultReceiveTopic);
          clientRef.current.subscribe(defaultReceiveTopic, (err) => {
            if (!err) {
              message.info(`Subscribed to default receive topic: ${defaultReceiveTopic}`);
            } else {
              message.error('Failed to subscribe to default receive topic');
            }
          });
        }
      });

      // 接收消息回调
      clientRef.current.on('message', (receivedTopic, payload) => {
        try {
          const msg = payload.toString();
          let parsedData = null;
          try {
            parsedData = JSON.parse(msg);
            setCurrentData(parsedData);
          } catch (e) {
            console.log('Received non-JSON message');
          }

          // 更新消息列表（最新消息在最前）
          setReceivedMessages(prev => [{
            topic: receivedTopic,
            message: msg,
            parsedData,
            time: new Date()
          }, ...prev]);
        } catch (error) {
          console.error('Error processing message:', error);
        }
      });

      // 连接错误回调
      clientRef.current.on('error', (err) => {
        console.error('Connection error:', err);
        setConnectionStatus('error');
        setLoading(false);
        message.error(`Connection error: ${err.message}`);
        clientRef.current.end();
      });

      // 重连回调
      clientRef.current.on('reconnect', () => {
        setConnectionStatus('reconnecting');
        message.loading('Reconnecting to MQTT broker...');
      });

      // 断开连接回调
      clientRef.current.on('close', () => {
        setConnectionStatus('disconnected');
        setLoading(false);
        message.warning('Disconnected from MQTT broker');
      });
    } catch (error) {
      console.error('Connection failed:', error);
      setLoading(false);
      message.error('Failed to connect: Please check your settings');
    }
  };

  // 断开MQTT连接
  const disconnect = () => {
    if (clientRef.current) {
      clientRef.current.end();
      clientRef.current = null;
      setConnectionStatus('disconnected');
      message.info('Disconnected from MQTT broker');
    }
  };

  // 发送消息（使用独立发送主题）
  const sendMessage = () => {
    if (!clientRef.current || connectionStatus !== 'connected' || !messageContent || !sendTopic) {
      message.warning('Please check: 1. Connection status 2. Send Topic 3. Message content');
      return;
    }

    clientRef.current.publish(sendTopic, messageContent, (err) => {
      if (err) {
        console.error('Failed to publish message:', err);
        message.error('Failed to send message');
      } else {
        message.success(`Message sent to topic: ${sendTopic}`);
        setMessageContent('');
      }
    });
  };

  // 格式化时间显示
  const formatTime = (date) => {
    return new Date(date).toLocaleString('zh-CN', {
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit'
    });
  };

  // 获取连接状态标签
  const getStatusTag = () => {
    switch (connectionStatus) {
      case 'connected':
        return <Badge status="success" text="Connected" />;
      case 'disconnected':
        return <Badge status="default" text="Disconnected" />;
      case 'reconnecting':
        return <Badge status="processing" text="Reconnecting" />;
      case 'error':
        return <Badge status="error" text="Connection Error" />;
      default:
        return <Badge status="warning" text={connectionStatus} />;
    }
  };

  // 获取RSSI信号强度等级 - 添加了范围说明
  const getRssiLevel = (rssi) => {
    if (rssi >= -50) {
      return { 
        level: 'Excellent', 
        icon: <WifiOutlined style={{ color: '#52c41a', fontSize: '16px' }} />,
        range: '≥ -50 dBm'
      };
    }
    if (rssi >= -70) {
      return { 
        level: 'Good', 
        icon: <WifiOutlined style={{ color: '#faad14', fontSize: '16px' }} />,
        range: '-51 至 -70 dBm'
      };
    }
    if (rssi >= -80) {
      return { 
        level: 'Fair', 
        icon: <WifiOutlined style={{ color: '#fa8c16', fontSize: '16px' }} />,
        range: '-71 至 -80 dBm'
      };
    }
    return { 
      level: 'Weak', 
      icon: <WifiOutlined style={{ color: '#f5222d', fontSize: '16px' }} />,
      range: '< -80 dBm'
    };
  };

  // 渲染WiFi图标（无数据时显示默认灰色图标）
  const renderWifiIcon = (rssi) => {
    if (rssi !== undefined) {
      const { icon } = getRssiLevel(rssi);
      return icon;
    }
    // 未连接/无数据时的默认图标
    return <WifiOutlined style={{ color: '#ccc', fontSize: '24px' }} />;
  };

  // 组件卸载时断开连接
  useEffect(() => {
    return () => {
      if (clientRef.current) {
        clientRef.current.end();
      }
    };
  }, []);

  // 消息列表列定义
  const messageColumns = [
    {
      title: 'Time',
      dataIndex: 'time',
      key: 'time',
      render: (time) => formatTime(time),
      width: '22%',
      responsive: ['md']
    },
    {
      title: 'Topic',
      dataIndex: 'topic',
      key: 'topic',
      render: (topic) => <Tag color="blue" ellipsis={{ rows: 1, expandable: false }}>{topic}</Tag>,
      width: '23%',
      responsive: ['sm']
    },
    {
      title: 'Message',
      dataIndex: 'message',
      key: 'message',
      render: (msg, record) => (
        <Collapse defaultActiveKey={[]} bordered={false}>
          <Panel header="View Details" key="1" style={{ padding: '0' }}>
            {record.parsedData ? (
              <pre style={{
                whiteSpace: 'pre-wrap',
                wordBreak: 'break-all',
                margin: '10px 0',
                padding: '10px',
                backgroundColor: '#f5f5f5',
                borderRadius: '4px'
              }}>
                {JSON.stringify(record.parsedData, null, 2)}
              </pre>
            ) : (
              <div style={{ padding: '10px' }}>{msg}</div>
            )}
          </Panel>
        </Collapse>
      )
    }
  ];

  return (
    <Layout style={{ minHeight: '100vh' }}>
      {/* 顶部导航栏 */}
      <Header style={{
        background: '#fff',
        padding: '0 20px',
        boxShadow: '0 2px 8px rgba(0,0,0,0.1)',
        zIndex: 1
      }}>
        <div style={{ display: 'flex', alignItems: 'center', height: '100%' }}>
          <WifiOutlined style={{ fontSize: '24px', color: '#1890ff', marginRight: '12px' }} />
          <Title level={3} style={{ margin: 0, color: '#1f2329' }}>WiFi信号探测监控</Title>
          <div style={{ marginLeft: 'auto' }}>
            {getStatusTag()}
          </div>
        </div>
      </Header>

      {/* 主要内容区 */}
      <Content style={{ padding: '20px', background: '#f0f2f5' }}>
        <Row gutter={[20, 20]}>
          {/* 左侧配置区域 */}
          <Col xs={24} md={8}>
            {/* 连接设置卡片 */}
            <Card
              title={<div style={{ display: 'flex', alignItems: 'center' }}>
                <SettingOutlined style={{ marginRight: '8px' }} />
                Connection Settings
              </div>}
              bordered={true}
              style={{ marginBottom: '20px' }}
              bodyStyle={{ padding: '16px' }}
            >
              {/* MAC地址选择 */}
              <FormItem
                label="MAC Address"
                rules={[{ required: true, message: 'Please select a MAC address' }]}
              >
                <Space style={{ width: '100%' }}>
                  <Select
                    value={selectedMac}
                    onChange={handleMacChange}
                    placeholder="Select a MAC address"
                    style={{
                      width: 'calc(100% - 100px)',
                      minWidth: '200px',
                      flexShrink: 0
                    }}
                    loading={loadingMac}
                    showSearch
                    filterOption={(input, option) =>
                      option?.children.toLowerCase().indexOf(input.toLowerCase()) >= 0
                    }
                  >
                    {macList.map(item => (
                      <Option key={item.id} value={item.mac}>
                        <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {item.name ? `${item.name} (${item.mac})` : item.mac}
                        </div>
                      </Option>
                    ))}
                  </Select>
                  <Button
                    icon={<SyncOutlined />}
                    onClick={fetchMacList}
                    loading={loadingMac}
                    size="small"
                  />
                  <Button
                    type="primary"
                    icon={<PlusOutlined />}
                    onClick={() => setAddMacModalVisible(true)}
                    size="small"
                  />
                </Space>
              </FormItem>

              {/* 连接/断开按钮 */}
              <Form
                form={form}
                layout="vertical"
                initialValues={initialClientOptions}
                size="middle"
              >
                <FormItem>
                  <Space direction="vertical" size="middle" style={{ width: '100%' }}>
                    <Button
                      type="primary"
                      icon={<LinkOutlined />}
                      onClick={connect}
                      disabled={connectionStatus === 'connected' || loading}
                      loading={loading}
                      block
                    >
                      Connect
                    </Button>
                    <Button
                      danger
                      icon={<DisconnectOutlined />}
                      onClick={disconnect}
                      disabled={connectionStatus !== 'connected'}
                      block
                    >
                      Disconnect
                    </Button>
                  </Space>
                </FormItem>
              </Form>
            </Card>

            {/* 发送消息卡片 */}
            <Card
              title={<div style={{ display: 'flex', alignItems: 'center' }}>
                <SendOutlined style={{ marginRight: '8px' }} />
                Send Message
              </div>}
              bordered={true}
              style={{ marginBottom: '20px' }}
              bodyStyle={{ padding: '16px' }}
            >
              <Form layout="vertical" size="middle">
                {/* 发送主题输入框 */}
                <FormItem
                  label="Send Topic"
                  rules={[{ required: true, message: 'Please input send topic' }]}
                >
                  <Input
                    value={sendTopic}
                    onChange={(e) => setSendTopic(e.target.value)}
                    placeholder="e.g., /wifi/64E8337DE660/command"
                  />
                </FormItem>
                {/* 消息内容输入框 */}
                <FormItem
                  label="Message"
                  rules={[{ required: true, message: 'Please input message content' }]}
                >
                  <Input
                    value={messageContent}
                    onChange={(e) => setMessageContent(e.target.value)}
                    placeholder="e.g., {&quot;command&quot;: &quot;refresh&quot;}"
                    onPressEnter={sendMessage}
                  />
                </FormItem>
                {/* 发送按钮 */}
                <FormItem>
                  <Button
                    type="primary"
                    icon={<SendOutlined />}
                    onClick={sendMessage}
                    disabled={connectionStatus !== 'connected' || !sendTopic}
                    block
                  >
                    Send Message
                  </Button>
                </FormItem>
              </Form>
            </Card>
          </Col>

          {/* 右侧数据展示区域 */}
          <Col xs={24} md={16}>
            {/* WiFi状态卡片 */}
            <Card
              title={<div style={{ display: 'flex', alignItems: 'center' }}>
                <WifiOutlined style={{ marginRight: '8px' }} />
                当前WiFi状态
              </div>}
              bordered={true}
              style={{ marginBottom: '20px' }}
              bodyStyle={{ padding: '20px' }}
            >
              {currentData ? (
                // 有数据时展示详细信息
                <div>
                  <Row gutter={[16, 24]}>
                    {/* RSSI信号强度 - 添加了Tooltip提示 */}
                    <Col xs={12} sm={6}>
                      <div style={{ marginBottom: '8px' }}>
                        <Text type="secondary">RSSI (Signal Strength)</Text>
                      </div>
                      <Statistic
                        value={currentData.rssi}
                        precision={0}
                        valueStyle={{
                          color: currentData.rssi >= -70 ? '#52c41a' : '#f5222d',
                          fontSize: '20px'
                        }}
                        prefix={currentData.rssi >= -70 ? <ArrowUpOutlined /> : <ArrowDownOutlined />}
                        suffix="dBm"
                      />
                      <div style={{ marginTop: '8px', display: 'flex', alignItems: 'center' }}>
                        <Tooltip 
                          title={`${getRssiLevel(currentData.rssi).level}: ${getRssiLevel(currentData.rssi).range}`}
                          placement="right"
                        >
                          <span style={{ cursor: 'help' }}>
                            {getRssiLevel(currentData.rssi).icon}
                          </span>
                        </Tooltip>
                        <Text style={{ marginLeft: '4px' }}>{getRssiLevel(currentData.rssi).level}</Text>
                      </div>
                    </Col>
                    {/* 数据计数 */}
                    <Col xs={12} sm={6}>
                      <div style={{ marginBottom: '8px' }}>
                        <Text type="secondary">Data Count</Text>
                      </div>
                      <Statistic
                        value={currentData.count}
                        precision={0}
                        valueStyle={{ color: '#1890ff', fontSize: '20px' }}
                        prefix={<DatabaseOutlined />}
                      />
                    </Col>
                    {/* MAC地址 */}
                    <Col xs={12} sm={6}>
                      <div style={{ marginBottom: '8px' }}>
                        <Text type="secondary">MAC Address</Text>
                      </div>
                      <Statistic
                        value={currentData.mac || 'N/A'}
                        valueStyle={{ color: '#722ed1', fontSize: '16px' }}
                        format={(val) => <div style={{ wordBreak: 'break-all' }}>{val}</div>}
                      />
                    </Col>
                    {/* WiFi名称 */}
                    <Col xs={12} sm={6}>
                      <div style={{ marginBottom: '8px' }}>
                        <Text type="secondary">WiFi Name</Text>
                      </div>
                      <Statistic
                        value={currentData.wifi || 'N/A'}
                        valueStyle={{ color: '#fa8c16', fontSize: '16px' }}
                      />
                    </Col>
                  </Row>

                  {/* 详细信息折叠面板 */}
                  <Divider orientation="left" style={{ margin: '24px 0 16px' }}>
                    Detailed Information
                  </Divider>
                  <Collapse defaultActiveKey={[]} bordered={true}>
                    <Panel header="Raw JSON Data" key="raw">
                      <pre style={{
                        whiteSpace: 'pre-wrap',
                        wordBreak: 'break-all',
                        maxHeight: '400px',
                        overflow: 'auto',
                        padding: '12px',
                        backgroundColor: '#f5f5f5',
                        borderRadius: '4px'
                      }}>
                        {JSON.stringify(currentData, null, 2)}
                      </pre>
                    </Panel>

                    {/* 大数组数据展示（如果存在） */}
                    {currentData.large_array && (
                      <Panel header={`Large Array (Total ${currentData.large_array.length} items)`} key="array">
                        <div style={{ maxHeight: '400px', overflow: 'auto', padding: '0 8px' }}>
                          <Paragraph style={{ margin: '8px 0' }}>
                            <Text type="secondary">First 10 items: </Text>
                            {currentData.large_array.slice(0, 10).join(', ')}
                            {currentData.large_array.length > 10 && ', ...'}
                          </Paragraph>
                          <Paragraph style={{ margin: '8px 0' }}>
                            <Text type="secondary">Last 10 items: </Text>
                            {currentData.large_array.slice(-10).join(', ')}
                          </Paragraph>
                          <Paragraph style={{ margin: '8px 0' }}>
                            <Text type="secondary">Non-zero items count: </Text>
                            {currentData.large_array.filter(x => x !== 0).length}
                          </Paragraph>
                          <Paragraph style={{ margin: '8px 0' }}>
                            <Text type="secondary">Array sum: </Text>
                            {currentData.large_array.reduce((acc, curr) => acc + curr, 0)}
                          </Paragraph>
                        </div>
                      </Panel>
                    )}
                  </Collapse>
                </div>
              ) : (
                // 未连接/无数据时显示默认图标+提示
                <div style={{ 
                  textAlign: 'center', 
                  padding: '60px 0', 
                  backgroundColor: '#fff', 
                  borderRadius: '8px',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center'
                }}>
                  {/* 默认WiFi图标 */}
                  <div style={{ marginBottom: '20px' }}>
                    {renderWifiIcon()}
                  </div>
                  
                  {/* 状态提示文字 */}
                  {connectionStatus === 'connected' ? (
                    <div>
                      <Spin size="large" tip="Waiting for WiFi data..." />
                      <p style={{ marginTop: '20px', color: '#666' }}>
                        No data received yet. Please wait or check the device.
                      </p>
                    </div>
                  ) : (
                    <div>
                      <Text type="secondary" style={{ fontSize: '16px' }}>
                        Not connected to MQTT server
                      </Text>
                      <p style={{ marginTop: '12px', color: '#999' }}>
                        Please select a MAC address and click "Connect" to view WiFi status
                      </p>
                    </div>
                  )}
                </div>
              )}
            </Card>

            {/* 消息历史记录卡片 */}
            <Card
              title={<div style={{ display: 'flex', alignItems: 'center' }}>
                <DatabaseOutlined style={{ marginRight: '8px' }} />
                消息窗口 (Latest First)
              </div>}
              bordered={true}
              bodyStyle={{ padding: '16px' }}
            >
              <Table
                dataSource={receivedMessages}
                columns={messageColumns}
                rowKey={(record, index) => `msg-${index}`}
                pagination={{
                  pageSize: 5,
                  showSizeChanger: true,
                  pageSizeOptions: ['5', '10', '20'],
                  showTotal: (total) => `Total ${total} messages`
                }}
                scroll={{ x: 'max-content' }}
                locale={{ emptyText: 'No messages received yet' }}
                size="middle"
              />
            </Card>
          </Col>
        </Row>
      </Content>

      {/* 添加MAC地址模态框 */}
      <Modal
        title="添加WiFi探测器"
        open={addMacModalVisible}
        onCancel={() => {
          setAddMacModalVisible(false);
          addMacForm.resetFields();
        }}
        footer={[
          <Button key="cancel" onClick={() => {
            setAddMacModalVisible(false);
            addMacForm.resetFields();
          }}>
            Cancel
          </Button>,
          <Button key="submit" type="primary" loading={addingMac} onClick={addMacAddress}>
            Add
          </Button>
        ]}
      >
        <Form
          form={addMacForm}
          layout="vertical"
          name="add_mac_form"
        >
          <FormItem
            name="name"
            label="Device Name"
            rules={[{ required: true, message: 'Please input device name' }]}
          >
            <Input placeholder="e.g., 测试设备" />
          </FormItem>
          <FormItem
            name="mac"
            label="MAC Address"
            rules={[
              { required: true, message: 'Please input MAC address' },
              {
                pattern: /^[A-Fa-f0-9]{12}$|^[A-Fa-f0-9]{2}(:[A-Fa-f0-9]{2}){5}$/,
                message: 'MAC address format is invalid (e.g., 64E8337DE660 or 64:E8:33:7D:E6:60)'
              }
            ]}
          >
            <Input placeholder="e.g., 64E8337DE660" />
          </FormItem>
        </Form>
      </Modal>

      {/* 页脚 */}
      <Footer style={{ textAlign: 'center', color: '#666', background: '#fff' }}>
        WiFi Signal MQTT Monitor ©{new Date().getFullYear()} | Built with React & Ant Design
      </Footer>
    </Layout>
  );
};

export default MQTTClientAntd;
